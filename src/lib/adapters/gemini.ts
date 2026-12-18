import "server-only";
import type { MoodLevel, MorningBriefing, RiskLevel } from "@/types";
import { geminiFallbackModel, geminiModel } from "./env";
import { earliestGeminiKeyReturn, isDailyQuota, kstHourLabel, nextPacificMidnight, pickGeminiKey, restGeminiKey } from "./geminiKeys";
import { UpstreamError, fetchWithTimeout } from "./upstream";

/**
 * [Phase 2] Gemini 어댑터 (Structured JSON Output + 코드 스키마 검증).
 * 환각 방지: Gemini 는 텍스트 요약·분류·쉬운 풀이만 담당하고, 모든 수치는 코드로 계산합니다.
 * 모델명은 GEMINI_MODEL (기본 gemini-3.5-flash), 대체 모델 GEMINI_FALLBACK_MODEL (기본 gemini-3.5-flash-lite).
 */

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/** Gemini responseSchema (OpenAPI 부분집합) */
type Schema =
  | { type: "STRING"; enum?: string[]; description?: string }
  | { type: "INTEGER"; description?: string }
  | { type: "ARRAY"; items: Schema; minItems?: number; maxItems?: number; description?: string }
  | {
      type: "OBJECT";
      properties: Record<string, Schema>;
      required?: string[];
      propertyOrdering?: string[];
      description?: string;
    };

class SchemaError extends Error {}

class ModelNotFoundError extends Error {}

/** 잠깐 기다리면 풀릴 수 있는 오류 (429 한도, 5xx 과부하, 시간 초과) */
class TransientError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** 하루 한도 소진: 기다려도 오늘은 안 풀림 */
    public readonly daily = false,
  ) {
    super(message);
  }
}

/** 이 키가 한도에 걸려 다음 키로 바로 넘어갈 수 있을 때 (기다리지 않고 즉시 다시 시도) */
class KeySwitchError extends Error {}

/** 모든 키가 하루 한도를 다 써서 기다려도 소용없을 때 (재시도하지 않음) */
class AllKeysRestingError extends TransientError {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 이 모델이 생각(thinking) 설정을 거부함 → 설정을 빼고 바로 다시 시도 */
class ThinkingUnsupportedError extends Error {}

/**
 * 생각(thinking) 단계 줄이기 (light 로 부른 작업만: 지금은 재무 2줄 해설).
 * 코드가 계산한 사실을 풀어 쓰는 작업은 깊은 생각이 필요 없고, 생각 단계가 응답 시간을 몇 초씩 늘립니다.
 * 뉴스·공시 요약처럼 기사별 판정이 들어가는 작업은 모델 기본값 그대로 둡니다.
 *  - Gemini 3 계열: thinkingLevel "low"
 *  - Gemini 2.5 Flash 계열: thinkingBudget 0 (Pro 는 0 을 허용하지 않아 건드리지 않음)
 *  - GEMINI_THINKING=default 면 모델 기본값 그대로
 * 모델이 설정을 거부하면(400) 그 모델은 기억해 두고 설정 없이 다시 부릅니다.
 */
const gt = globalThis as unknown as { __geminiNoThinking?: Set<string> };
const noThinking = (gt.__geminiNoThinking ??= new Set<string>());

export function thinkingConfigFor(model: string): Record<string, unknown> | null {
  if (process.env.GEMINI_THINKING?.trim().toLowerCase() === "default") return null;
  if (noThinking.has(model)) return null;
  const n = model.replace(/^models\//, "");
  if (/^gemini-[3-9]/.test(n)) return { thinkingLevel: "low" };
  if (/^gemini-2\.5-flash/.test(n)) return { thinkingBudget: 0 };
  return null;
}

/**
 * 모델 자동 선택: 설정한 모델이 404(종료·미지원)면 ListModels 로 지금 쓸 수 있는
 * Flash 계열 모델을 골라 하루 동안 기억합니다. (모델은 자주 종료·교체되므로)
 */
const g = globalThis as unknown as { __geminiAutoModel?: { at: number; name: string } };
const AUTO_MODEL_TTL = 24 * 60 * 60 * 1000;

function activeModel(): string {
  const auto = g.__geminiAutoModel;
  return auto && Date.now() - auto.at < AUTO_MODEL_TTL ? auto.name : geminiModel();
}

/** 이름 → 정렬 점수 (높을수록 우선). 정식(stable) Flash > Flash-Lite, 버전이 높을수록 우선 */
export function scoreModel(name: string): number {
  const n = name.replace(/^models\//, "");
  if (!/^gemini-/.test(n) || !/flash/.test(n)) return -1;
  if (/(preview|exp|image|tts|live|audio|thinking|embedding|native|computer|robotics|latest)/.test(n)) return -1;
  const ver = Number(n.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  return ver * 10 + (/lite/.test(n) ? 0 : 1);
}

async function listCandidateModels(key: string, exclude: string): Promise<string[]> {
  try {
    const res = await fetchWithTimeout("gemini", `${API_BASE}?pageSize=1000`, { headers: { "x-goog-api-key": key } }, 10_000);
    if (!res.ok) return [];
    const json = (await res.json()) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
    return (json.models ?? [])
      .filter((m) => m.name && m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => m.name!.replace(/^models\//, ""))
      .filter((n) => n !== exclude && scoreModel(n) >= 0)
      .sort((a, b) => scoreModel(b) - scoreModel(a));
  } catch {
    return [];
  }
}

async function callGeminiOnce(system: string, prompt: string, schema: Schema, light: boolean): Promise<unknown> {
  const model = activeModel();
  try {
    return await callGeminiModel(model, system, prompt, schema, light);
  } catch (err) {
    if (!(err instanceof ModelNotFoundError)) throw err;
  }
  // 목록에 있어도 새 사용자에게 막힌 모델이 있을 수 있어 상위 후보 3개까지 차례로 시도
  const picked = pickGeminiKey(model);
  const candidates = picked.key ? (await listCandidateModels(picked.key, model)).slice(0, 3) : [];
  for (const cand of candidates) {
    try {
      const out = await callGeminiModel(cand, system, prompt, schema, light);
      console.warn(`[gemini] 모델 ${model} 을(를) 쓸 수 없어 ${cand} 으로 자동 전환했어요.`);
      g.__geminiAutoModel = { at: Date.now(), name: cand };
      return out;
    } catch (e) {
      if (!(e instanceof ModelNotFoundError)) throw e;
    }
  }
  throw new UpstreamError("gemini", "error", `Gemini 모델(${model})을 쓸 수 없어요. GEMINI_MODEL 값을 확인해 주세요.`);
}

async function callGeminiModel(model: string, system: string, prompt: string, schema: Schema, light = false): Promise<unknown> {
  const picked = pickGeminiKey(model);
  if (picked.total === 0) {
    throw new UpstreamError("gemini", "missing_key", "Gemini 키(GEMINI_API_KEY)가 설정되지 않아 AI 요약 대신 기본 정리를 보여드려요.");
  }
  if (!picked.key) {
    // 모든 키가 쉬는 중: 부딪혀 보지 않고 바로 알려서 호출 수를 아낀다
    const back = earliestGeminiKeyReturn(model);
    if (back && back - Date.now() > 5 * 60_000) {
      throw new AllKeysRestingError(429, `오늘 Gemini 무료 사용 한도를 모두 썼어요. 한국 시간 ${kstHourLabel(back)}에 다시 풀려요.`, true);
    }
    throw new TransientError(429, "Gemini 무료 사용 한도를 잠시 넘었어요.");
  }
  const { key, index } = picked;
  const thinking = light ? thinkingConfigFor(model) : null;
  let res: Response;
  try {
    res = await fetchWithTimeout(
    "gemini",
    `${API_BASE}/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: schema,
          ...(thinking ? { thinkingConfig: thinking } : {}),
        },
      }),
    },
    20_000,
  );
  } catch (err) {
    // 시간 초과·연결 끊김도 재시도 대상
    throw new TransientError(0, err instanceof Error ? err.message : "Gemini 연결 오류");
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 429) {
      const daily = isDailyQuota(body);
      // 하루 한도면 초기화까지 쉬게 한다. 분당 한도는 예비 키가 있을 때만 1분 쉬게 해서 바로 넘어간다
      // (키가 하나뿐이면 기존처럼 잠깐 기다렸다 같은 키로 다시 시도)
      if (daily) restGeminiKey(index, model, nextPacificMidnight());
      else if (picked.total > 1) restGeminiKey(index, model, Date.now() + 60_000);
      if (picked.total > 1 && pickGeminiKey(model).key) {
        console.warn(`[gemini] ${index + 1}번 키가 ${model} ${daily ? "하루" : "분당"} 한도에 걸려 다음 키로 넘어가요.`);
        throw new KeySwitchError();
      }
    }
    if (res.status === 400 && thinking && /thinking/i.test(body)) {
      noThinking.add(model);
      console.warn(`[gemini] ${model} 이(가) 생각 단계 설정을 받지 않아 설정 없이 다시 불러요.`);
      throw new ThinkingUnsupportedError();
    }
    // 401: 새 형식(AQ.) 키가 잘못됐을 때 Google 이 돌려주는 코드
    const badKey = res.status === 401 || (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(body));
    if (badKey || res.status === 403) {
      // 예비 키가 잘못됐거나 권한이 없으면 그 키만 오늘 하루 빼고 다른 키로
      if (picked.total > 1) {
        restGeminiKey(index, model, nextPacificMidnight());
        if (pickGeminiKey(model).key) {
          console.warn(`[gemini] ${index + 1}번 키를 쓸 수 없어(${res.status}) 다음 키로 넘어가요.`);
          throw new KeySwitchError();
        }
      }
    }
    if (badKey) {
      throw new UpstreamError("gemini", "missing_key", "Gemini 키가 올바르지 않아 AI 요약 대신 기본 정리를 보여드려요.");
    }
    if (res.status === 403) {
      throw new UpstreamError("gemini", "missing_key", "Gemini 키에 이 모델 사용 권한이 없어 AI 요약 대신 기본 정리를 보여드려요.");
    }
    if (res.status === 404) {
      throw new ModelNotFoundError(model);
    }
    if (res.status === 429) {
      const daily = isDailyQuota(body);
      throw new TransientError(
        429,
        daily
          ? `오늘 Gemini 무료 사용 한도를 모두 썼어요. 한국 시간 ${kstHourLabel(nextPacificMidnight())}에 다시 풀려요.`
          : "Gemini 무료 사용 한도를 잠시 넘었어요.",
        daily,
      );
    }
    if (res.status >= 500) {
      throw new TransientError(res.status, `Gemini 서버가 잠시 붐벼서 AI 요약을 만들지 못했어요(${res.status}).`);
    }
    throw new UpstreamError("gemini", "error", `Gemini 응답 오류(${res.status})로 AI 요약을 건너뛰었어요.`);
  }

  const json = (await res.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  } | null;
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) {
    const reason = json?.promptFeedback?.blockReason ?? json?.candidates?.[0]?.finishReason ?? "빈 응답";
    throw new UpstreamError("gemini", "error", `Gemini가 답을 주지 않았어요(${reason}). 기본 정리를 보여드려요.`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new SchemaError("JSON 파싱 실패");
  }
}

const BACKOFF_MS = [1_500, 4_000]; // 429·5xx 재시도 간격 (최대 2회, ±30% 흔들어 동시 재시도 몰림 방지)
const TOTAL_BUDGET_MS = 45_000; // API Route maxDuration(60초) 안에서 끝내기
/** 기본·대체 모델이 모두 503 일 때 한 번씩 더 시도해 볼 다른 Flash 모델 수 */
const EXTRA_MODELS = 2;

const jitter = (ms: number) => Math.round(ms * (0.7 + Math.random() * 0.6));

/**
 * 호출 + 스키마 검증.
 * 1) 기본 모델: 429·5xx·시간 초과는 백오프(1.5초, 4초)로 2회 재시도
 * 2) 그래도 실패하면 GEMINI_FALLBACK_MODEL 로 같은 규칙
 * 3) 둘 다 과부하(5xx·시간 초과)면 ListModels 로 찾은 다른 Flash 모델을 1번씩 (최대 2개)
 * - 응답 형식(스키마) 불일치: 모델마다 1회 재시도
 * - 실패하면 UpstreamError.retryable 로 "잠시 뒤 다시 하면 될 오류"인지 알려 화면이 자동 재시도하게 함
 */
async function generateJson<T>(
  system: string,
  prompt: string,
  schema: Schema,
  validate: (raw: unknown) => T,
  /** true: 생각 단계를 낮춰 빠르게 (코드가 만든 사실을 풀어 쓰기만 하는 작업용) */
  light = false,
  /** 전체 재시도 시간 예산 (기본 45초). 앞 단계에서 시간을 쓴 라우트는 더 짧게 줍니다 */
  budgetMs = TOTAL_BUDGET_MS,
  /** true: 대체 모델(기본 flash-lite)을 먼저 써서 무료 한도를 아낌 (레이더 묶음 해설용) */
  preferLite = false,
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  const primary = activeModel();
  const fallback = geminiFallbackModel();
  let lastErr: unknown;

  const runModel = async (which: "primary" | string, retries: number): Promise<{ ok: true; value: T } | { ok: false }> => {
    let schemaRetried = false;
    let keySwitches = 0;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (Date.now() >= deadline) break;
      try {
        const raw =
          which === "primary"
            ? await callGeminiOnce(system, prompt, schema, light)
            : await callGeminiModel(which, system, prompt, schema, light);
        return { ok: true, value: validate(raw) };
      } catch (err) {
        lastErr = err;
        if (err instanceof KeySwitchError && keySwitches < 5) {
          keySwitches++;
          attempt--; // 다음 키로 즉시 재시도 (백오프 횟수에 넣지 않음)
          continue;
        }
        if (err instanceof ThinkingUnsupportedError) {
          attempt--; // 설정만 빼고 즉시 다시 (모델별로 한 번만 일어남)
          continue;
        }
        if (err instanceof SchemaError && !schemaRetried) {
          schemaRetried = true;
          attempt--; // 형식 재시도는 백오프 횟수에 넣지 않음
          continue;
        }
        if (err instanceof TransientError && err.daily) break;
        if (err instanceof TransientError && attempt < retries) {
          await sleep(Math.min(jitter(BACKOFF_MS[attempt]), Math.max(0, deadline - Date.now())));
          continue;
        }
        break;
      }
    }
    return { ok: false };
  };

  // 키 문제는 다른 모델로 바꿔도 같으므로 바로 중단
  const keyProblem = () => lastErr instanceof UpstreamError && lastErr.kind === "missing_key";
  const liteFirst = preferLite && !!fallback && fallback !== primary;

  const first = await runModel(liteFirst ? fallback! : "primary", BACKOFF_MS.length);
  if (first.ok) return first.value;

  if (!keyProblem() && fallback && fallback !== primary) {
    console.warn(`[gemini] ${liteFirst ? fallback : primary} 실패 → ${liteFirst ? primary : `대체 모델 ${fallback}`} 로 다시 시도`);
    const second = await runModel(liteFirst ? "primary" : fallback, BACKOFF_MS.length);
    if (second.ok) return second.value;
  }

  // 3단계: 과부하(5xx·시간 초과)일 때만 다른 Flash 모델로 우회
  const overloaded = lastErr instanceof TransientError && (lastErr.status >= 500 || lastErr.status === 0);
  if (!keyProblem() && overloaded && Date.now() < deadline - 3_000) {
    const picked = pickGeminiKey(primary);
    const extras = picked.key
      ? (await listCandidateModels(picked.key, primary)).filter((m) => m !== fallback).slice(0, EXTRA_MODELS)
      : [];
    for (const m of extras) {
      if (Date.now() >= deadline - 3_000) break;
      console.warn(`[gemini] 기본·대체 모델이 붐벼서 ${m} 로 우회`);
      const r = await runModel(m, 0);
      if (r.ok) return r.value;
    }
  }

  if (lastErr instanceof SchemaError) {
    throw new UpstreamError("gemini", "error", "Gemini 응답 형식이 맞지 않아 기본 정리를 보여드려요.", { retryable: true });
  }
  if (lastErr instanceof KeySwitchError) {
    throw new UpstreamError("gemini", "error", "Gemini 키를 여러 번 바꿔 봤지만 모두 한도에 걸렸어요.", { retryable: true });
  }
  if (lastErr instanceof TransientError) {
    throw new UpstreamError("gemini", "error", lastErr.message, { retryable: !lastErr.daily });
  }
  if (lastErr instanceof ModelNotFoundError) {
    throw new UpstreamError("gemini", "error", `Gemini 모델(${lastErr.message})을 쓸 수 없어요. GEMINI_MODEL 값을 확인해 주세요.`);
  }
  throw lastErr;
}

// ─────────────────────────────────────────────────────────────
// 검증 도우미
// ─────────────────────────────────────────────────────────────

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s) return null;
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : s;
}

const RISKS: RiskLevel[] = ["POSITIVE", "DANGER", "NEUTRAL"];

// ─────────────────────────────────────────────────────────────
// ① 이슈·공시 요약
// ─────────────────────────────────────────────────────────────

export interface IssueSummaryInput {
  stockName: string;
  stockCode: string;
  /** index 는 1부터. reported_by = 같은 내용을 보도한 매체 수 */
  news: { index: number; title: string; press: string; published_at: string; reported_by: number }[];
  disclosures: { index: number; title: string; date: string }[];
}

export type NewsRelevance = "DIRECT" | "INDIRECT" | "UNRELATED";
export type NewsKind = "FACT" | "OPINION" | "PROMO";
export type NewsImpact = "POSITIVE" | "NEGATIVE" | "NEUTRAL";
export type NewsMateriality = "MAJOR" | "MINOR";

export interface IssueSummaryOutput {
  news_assessments: {
    index: number;
    relevance: NewsRelevance;
    kind: NewsKind;
    impact: NewsImpact;
    materiality: NewsMateriality;
  }[];
  one_line_summary: string;
  /** 근거들을 종합한 2~4문장 요약 (사실 먼저, 의견은 의견이라고 밝힘) */
  summary: string;
  /** 요약의 근거 뉴스 번호 */
  summary_news_refs: number[];
  summary_dart_refs: number[];
  reasons: {
    text: string;
    /** 이 일이 주가에 어떤 방향인지 */
    effect: NewsImpact;
    /** 왜 그 방향으로 보는지, 주가로 어떻게 이어지는지 (일반적인 원리) */
    why: string;
    news_refs: number[];
    dart_refs: number[];
  }[];
  dart_alerts: { index: number; easy_explanation: string; risk_level: RiskLevel }[];
}

const RELEVANCES: NewsRelevance[] = ["DIRECT", "INDIRECT", "UNRELATED"];
const KINDS: NewsKind[] = ["FACT", "OPINION", "PROMO"];
const IMPACTS: NewsImpact[] = ["POSITIVE", "NEGATIVE", "NEUTRAL"];
const MATERIALITIES: NewsMateriality[] = ["MAJOR", "MINOR"];

const ISSUE_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    news_assessments: {
      type: "ARRAY",
      description: "입력 뉴스 하나하나에 대한 판정 (뉴스 번호마다 하나씩)",
      items: {
        type: "OBJECT",
        properties: {
          index: { type: "INTEGER", description: "입력 뉴스 번호" },
          relevance: {
            type: "STRING",
            enum: RELEVANCES,
            description: "DIRECT=이 종목 자체 이야기, INDIRECT=업종·시장 이야기에 이름만 등장, UNRELATED=무관",
          },
          kind: {
            type: "STRING",
            enum: KINDS,
            description: "FACT=확인된 사실 보도(실적·계약·공시·수급·정책), OPINION=전망·의견·분석·목표가·추측, PROMO=광고·홍보·낚시",
          },
          impact: { type: "STRING", enum: IMPACTS, description: "이 종목 주가에 대한 방향" },
          materiality: {
            type: "STRING",
            enum: MATERIALITIES,
            description:
              "MAJOR=회사 규모에 비춰 실적·주가를 움직일 만한 일(실적, 대형 계약·수주, 인수합병, 증자, 소송·제재, 핵심 사업 변화, 대규모 매매). MINOR=그 밖의 소소한 일(일부 사업부 조직 개편, 인사, 행사, 사회공헌, 소규모 제품 출시)",
          },
        },
        required: ["index", "relevance", "kind", "impact", "materiality"],
        propertyOrdering: ["index", "relevance", "kind", "impact", "materiality"],
      },
    },
    one_line_summary: {
      type: "STRING",
      description: "summary 의 제목. 최근 상황 전체를 보여주는 40자 이내 한 문장",
    },
    summary: {
      type: "STRING",
      description: "reasons 와 판정 결과를 종합한 2~4문장, 250자 이내 요약. 확인된 사실 먼저, 전망·의견은 '~라는 분석도 있어요'처럼 의견임을 밝혀 함께",
    },
    summary_news_refs: { type: "ARRAY", items: { type: "INTEGER" }, description: "한 줄 요약의 근거 뉴스 번호들" },
    summary_dart_refs: { type: "ARRAY", items: { type: "INTEGER" }, description: "한 줄 요약의 근거 공시 번호들" },
    reasons: {
      type: "ARRAY",
      maxItems: 3,
      description: "상세 원인 최대 3줄. 각 줄은 근거 뉴스 번호 또는 공시 번호를 반드시 포함",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING", description: "무슨 일이 있었는지, 60자 이내 쉬운 문장" },
          effect: { type: "STRING", enum: IMPACTS, description: "이 일이 이 종목 주가에 보통 어떤 방향으로 작용하는지" },
          why: {
            type: "STRING",
            description:
              "왜 그 방향으로 보는지, 회사 이익·주주 몫·투자 심리로 어떻게 이어지는지 쉬운 원리 설명 1~2문장, 120자 이내. 영향이 작을 것 같으면 그렇게 말함",
          },
          news_refs: { type: "ARRAY", items: { type: "INTEGER" }, description: "근거 뉴스 번호들" },
          dart_refs: { type: "ARRAY", items: { type: "INTEGER" }, description: "근거 공시 번호들" },
        },
        required: ["text", "effect", "why", "news_refs", "dart_refs"],
        propertyOrdering: ["text", "effect", "why", "news_refs", "dart_refs"],
      },
    },
    dart_alerts: {
      type: "ARRAY",
      description: "입력으로 준 공시 각각에 대한 쉬운 풀이",
      items: {
        type: "OBJECT",
        properties: {
          index: { type: "INTEGER", description: "입력 공시 번호" },
          easy_explanation: { type: "STRING", description: "중학생도 알 수 있는 쉬운 풀이, 70자 이내" },
          risk_level: { type: "STRING", enum: RISKS },
        },
        required: ["index", "easy_explanation", "risk_level"],
        propertyOrdering: ["index", "easy_explanation", "risk_level"],
      },
    },
  },
  required: ["news_assessments", "reasons", "summary", "one_line_summary", "summary_news_refs", "summary_dart_refs", "dart_alerts"],
  // 기사 판정 → 이유 → 종합 요약 → 제목 순서로 쓰게 해서, 요약이 앞의 근거를 모두 반영하도록
  propertyOrdering: ["news_assessments", "reasons", "summary", "one_line_summary", "summary_news_refs", "summary_dart_refs", "dart_alerts"],
};

const ISSUE_SYSTEM = [
  "너는 국내 주식을 처음 하는 사람을 돕는 뉴스·공시 분석 도우미다. 먼저 기사를 하나씩 엄격하게 판정하고, 그다음 쓸모 있는 근거만으로 요약한다.",
  "판정 규칙:",
  "- relevance: 기사의 주인공이 이 종목이면 DIRECT. 업종·시장 기사에 이름만 스치면 INDIRECT. 동명이인·무관하면 UNRELATED.",
  "- kind: 이미 일어난 일(실적 발표, 계약 체결, 공시, 외국인·기관 매매, 정부 발표)만 FACT. '~할 듯', '~전망', '~기대', 목표가, 증권사 의견, 물음표 제목, 칼럼은 OPINION. 광고·홍보·낚시는 PROMO.",
  "- materiality: 회사 덩치에 비춰 판단한다. 대기업의 일부 사업부 조직 개편·인사·행사·소규모 신제품은 MINOR. 실적, 대형 계약, 인수합병, 증자, 소송·제재, 주력 사업 변화, 대규모 외국인·기관 매매는 MAJOR.",
  "- 애매하면 더 낮은 등급(INDIRECT, OPINION, MINOR)으로 판정한다.",
  "요약 규칙:",
  "1) 입력 뉴스 제목과 공시 제목에 적힌 내용만 쓴다. 없는 사실·숫자·주가·목표가를 만들지 않는다.",
  "2) summary 는 reasons 와 기사 판정을 종합한 2~4문장이다. 기사 하나를 옮겨 적지 않는다. 여러 매체가 보도한 MAJOR 사실과 공시로 지금 무슨 일이 있는지 먼저 쓰고, 이어서 시장의 전망·의견이 어느 쪽으로 갈리는지 '~라는 분석도 있어요'처럼 의견임을 밝혀 쓴다. 호재와 악재가 섞이면 둘 다 쓴다. MAJOR 사실이 없으면 '큰 소식 없이 ~ 정도가 있었어요'처럼 비중을 솔직하게 쓴다.",
  "   one_line_summary 는 summary 의 제목(40자 이내)이다. summary 에 쓴 근거 번호를 summary_news_refs·summary_dart_refs 에 모두 넣는다.",
  "3) reasons 는 DIRECT+FACT 기사와 공시를 우선 근거로, 중요한 것(MAJOR, 보도 매체 수 많은 것)부터 쓴다. 각 줄에는 근거 번호(news_refs 또는 dart_refs)를 반드시 넣는다. 근거 없는 줄, 같은 내용의 반복은 쓰지 않는다.",
  "4) reasons 의 why 에는 이 일이 왜 호재·악재·중립인지, 회사 이익·주주에게 돌아가는 몫·투자 심리 중 무엇을 거쳐 주가에 이어지는지 초보도 알 수 있게 원리로 설명한다. 예: '배당을 늘리면 주주가 받는 돈이 늘어 보통 주가에 좋게 받아들여져요. 다만 이미 알려진 내용이면 주가에 먼저 반영됐을 수 있어요.' 일부 사업부 조직 개편처럼 영향이 작으면 '당장 주가에 큰 영향은 없을 수 있어요'라고 솔직하게 쓴다. 기사에 없는 숫자·사실은 만들지 않는다.",
  "   summary 에도 주요 소식이 왜 호재 또는 악재로 받아들여지는지 한 문장 넣는다. 확인된 사실과 전망의 무게를 구분해서, 사실은 사실로, 전망은 '~라는 전망도 있어요'로 쓴다.",
  "   '신중한 접근이 필요해요', '지켜볼 필요가 있어요', '매수 기회' 같은 투자 조언 문장은 쓰지 않는다.",
  "5) 매수·매도 추천이나 '오를 것이다·내릴 것이다' 같은 주가 예측을 하지 않는다. 읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 쓴다.",
  "6) dart_alerts 는 입력 공시 번호마다 하나씩, 공시가 없으면 빈 배열.",
].join("\n");

function intList(v: unknown, valid: Set<number>): number[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is number => typeof x === "number").map(Math.trunc))].filter((x) => valid.has(x));
}

function validateIssue(raw: unknown, input: IssueSummaryInput): IssueSummaryOutput {
  if (!isObj(raw)) throw new SchemaError("객체 아님");
  const one = str(raw.one_line_summary, 50);
  if (!one) throw new SchemaError("one_line_summary");
  const summary = str(raw.summary, 300) ?? "";

  const newsIdx = new Set(input.news.map((n) => n.index));
  const dartIdx = new Set(input.disclosures.map((d) => d.index));

  const assessments: IssueSummaryOutput["news_assessments"] = [];
  const seenNews = new Set<number>();
  for (const a of Array.isArray(raw.news_assessments) ? raw.news_assessments : []) {
    if (!isObj(a)) continue;
    const idx = typeof a.index === "number" ? Math.trunc(a.index) : Number.NaN;
    const rel = RELEVANCES.find((r) => r === a.relevance);
    const kind = KINDS.find((k) => k === a.kind);
    const impact = IMPACTS.find((i) => i === a.impact);
    // 중요도가 빠지면 보수적으로 MINOR
    const materiality = MATERIALITIES.find((m) => m === a.materiality) ?? "MINOR";
    if (!newsIdx.has(idx) || seenNews.has(idx) || !rel || !kind || !impact) continue;
    seenNews.add(idx);
    assessments.push({ index: idx, relevance: rel, kind, impact, materiality });
  }
  // 뉴스가 있는데 판정이 절반도 안 오면 형식 오류로 보고 재요청
  if (input.news.length && assessments.length < Math.ceil(input.news.length / 2)) throw new SchemaError("news_assessments");

  const reasons: IssueSummaryOutput["reasons"] = [];
  for (const r of Array.isArray(raw.reasons) ? raw.reasons : []) {
    if (!isObj(r)) continue;
    const text = str(r.text, 80);
    if (!text) continue;
    reasons.push({
      text,
      effect: IMPACTS.find((i) => i === r.effect) ?? "NEUTRAL",
      why: str(r.why, 160) ?? "",
      news_refs: intList(r.news_refs, newsIdx),
      dart_refs: intList(r.dart_refs, dartIdx),
    });
    if (reasons.length === 3) break;
  }

  const seen = new Set<number>();
  const alerts: IssueSummaryOutput["dart_alerts"] = [];
  for (const a of Array.isArray(raw.dart_alerts) ? raw.dart_alerts : []) {
    if (!isObj(a)) continue;
    const idx = typeof a.index === "number" ? Math.trunc(a.index) : Number.NaN;
    const exp = str(a.easy_explanation, 90);
    const risk = typeof a.risk_level === "string" && RISKS.includes(a.risk_level as RiskLevel) ? (a.risk_level as RiskLevel) : null;
    if (!dartIdx.has(idx) || seen.has(idx) || !exp || !risk) continue;
    seen.add(idx);
    alerts.push({ index: idx, easy_explanation: exp, risk_level: risk });
  }
  return {
    news_assessments: assessments,
    one_line_summary: one,
    summary,
    summary_news_refs: intList(raw.summary_news_refs, newsIdx),
    summary_dart_refs: intList(raw.summary_dart_refs, dartIdx),
    reasons,
    dart_alerts: alerts,
  };
}

export async function summarizeIssue(input: IssueSummaryInput): Promise<IssueSummaryOutput> {
  const newsText = input.news.length
    ? input.news
        .map(
          (n) =>
            `[뉴스${n.index}] (${n.published_at.slice(0, 16).replace("T", " ")} UTC, ${n.press}${n.reported_by > 1 ? `, ${n.reported_by}개 매체 보도` : ""}) ${n.title}`,
        )
        .join("\n")
    : "(최근 뉴스 없음)";
  const dartText = input.disclosures.length
    ? input.disclosures.map((d) => `[공시${d.index}] (${d.date}) ${d.title}`).join("\n")
    : "(최근 7일 공시 없음)";
  const prompt = `종목: ${input.stockName} (${input.stockCode})\n\n## 최근 뉴스 (코드로 광고·무관·중복 기사를 1차로 거른 결과)\n${newsText}\n\n## 최근 7일 DART 공시\n${dartText}\n\n뉴스는 보도 매체가 많은 순서예요. 기사를 하나씩 판정한 뒤, 쓸모 있는 근거로만 JSON 을 작성해 주세요.`;
  return generateJson(ISSUE_SYSTEM, prompt, ISSUE_SCHEMA, (raw) => validateIssue(raw, input));
}

// ─────────────────────────────────────────────────────────────
// ② 재무 2줄 한글 해설
// ─────────────────────────────────────────────────────────────

const FIN_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      items: { type: "STRING" },
      minItems: 2,
      maxItems: 2,
      description: "쉬운 한국어 해설 정확히 2줄, 각 70자 이내",
    },
  },
  required: ["lines"],
};

const FIN_SYSTEM = [
  "너는 재무제표를 주식 초보자에게 쉽게 설명하는 도우미다.",
  "입력으로 받은 '사실' 문장에 있는 숫자와 판정만 사용한다. 새로운 숫자, 비율, 전망을 만들지 않는다.",
  "신호등 등급을 바꾸거나 반박하지 않는다. 매수·매도 추천을 하지 않는다.",
  "읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 정확히 2줄. 1줄째는 전체 상태, 2줄째는 가장 눈여겨볼 점.",
].join("\n");

/** 해설에 나온 숫자가 모두 사실 문장에 있는지 확인 (작은 정수 1~10 은 허용) */
export function numbersAreGrounded(lines: string[], facts: string[]): boolean {
  const factText = facts.join(" ").replace(/,/g, "");
  const nums = lines.join(" ").replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? [];
  return nums.every((n) => (Number(n) <= 10 && Number.isInteger(Number(n))) || factText.includes(n));
}

/** [종목 정보] 재무 해설과 같은 호출에 합승시키는 기업 2줄 소개 (AI 호출 횟수는 그대로 1회) */
const FIN_INTRO_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    lines: FIN_SCHEMA.type === "OBJECT" ? FIN_SCHEMA.properties.lines : { type: "STRING" },
    company_intro: {
      type: "ARRAY",
      items: { type: "STRING" },
      minItems: 2,
      maxItems: 2,
      description: "이 회사가 무엇을 팔아 돈을 버는지 쉬운 한국어 정확히 2줄, 각 60자 이내",
    },
  },
  required: ["lines", "company_intro"],
};

const FIN_INTRO_RULE = [
  "company_intro 는 '회사 정보' 문장과 널리 알려진 사실만으로, 이 회사가 무엇을 만들거나 팔아 돈을 버는지 2줄로 쓴다.",
  "잘 모르는 회사면 지어내지 말고 업종 정보만으로 일반적으로 설명한다. 회사 정보에 없는 숫자(매출, 점유율, 순위 등)는 쓰지 않는다.",
].join("\n");

export interface FinancialExplanation {
  lines: string[];
  /** 기업 2줄 소개 (companyFacts 를 주지 않았거나 검증에 실패하면 null) */
  intro: string[] | null;
}

export async function explainFinancials(input: {
  stockName: string;
  facts: string[];
  companyFacts?: string[];
}): Promise<FinancialExplanation> {
  const withIntro = !!input.companyFacts?.length;
  const companyBlock = withIntro ? `\n\n## 회사 정보\n${input.companyFacts!.map((f) => `- ${f}`).join("\n")}` : "";
  const ask = withIntro ? "위 사실로 2줄 해설(lines)과 회사 2줄 소개(company_intro)를" : "위 사실만으로 2줄 해설을";
  const prompt = `종목: ${input.stockName}\n\n## 사실 (코드로 계산한 값)\n${input.facts.map((f) => `- ${f}`).join("\n")}${companyBlock}\n\n${ask} JSON 으로 써 주세요.`;
  const system = withIntro ? `${FIN_SYSTEM}\n${FIN_INTRO_RULE}` : FIN_SYSTEM;
  return generateJson(system, prompt, withIntro ? FIN_INTRO_SCHEMA : FIN_SCHEMA, (raw) => {
    if (!isObj(raw) || !Array.isArray(raw.lines)) throw new SchemaError("lines");
    const lines = raw.lines.map((l) => str(l, 90)).filter((l): l is string => l !== null).slice(0, 2);
    if (lines.length !== 2) throw new SchemaError("lines 2줄 아님");
    if (!numbersAreGrounded(lines, input.facts)) throw new SchemaError("사실에 없는 숫자");

    // 소개는 덤: 형식이 틀리거나 근거 없는 숫자가 있으면 해설은 살리고 소개만 코드 문장으로
    let intro: string[] | null = null;
    if (withIntro && Array.isArray(raw.company_intro)) {
      const got = raw.company_intro.map((l) => str(l, 80)).filter((l): l is string => l !== null).slice(0, 2);
      if (got.length === 2 && numbersAreGrounded(got, [...input.facts, ...input.companyFacts!])) intro = got;
    }
    return { lines, intro };
  }, true); // 사실 풀어 쓰기라 생각 단계를 낮춰도 손해가 적음
}

// ─────────────────────────────────────────────────────────────
// [차트 분석] AI 쉬운 해설 — 코드가 계산한 사실 문장만 풀어 씀 (사용자가 버튼을 눌렀을 때만)
// ─────────────────────────────────────────────────────────────

const CHART_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      minItems: 3,
      maxItems: 3,
      description: "1줄: 지금 흐름, 2줄: 눈여겨볼 가격, 3줄: 최근 신호와 주의점. 각 줄 90자 이내",
      items: { type: "STRING" },
    },
  },
  required: ["lines"],
};

const CHART_SYSTEM = [
  "너는 주식 차트를 주식 초보자에게 쉽게 풀어 설명하는 도우미다.",
  "입력으로 받은 '사실' 문장에 있는 숫자·날짜·판정만 사용한다. 새로운 숫자, 목표가, 확률을 만들지 않는다.",
  "주가를 예측하거나 매수·매도를 권하지 않는다. '오를 것', '사세요' 같은 말 대신 '이 가격대를 지켜보면 좋아요'처럼 관찰 포인트로 말한다.",
  "골든크로스·정배열·매물대 같은 용어는 괄호 없이 쉬운 말로 풀어 쓴다.",
  "스토캐스틱·RSI 의 과매수는 '짧은 기간에 많이 올라 숨이 찬 상태', 과매도는 '많이 내려 지친 상태'처럼 쉬운 말로 풀고, 강한 상승장에서는 과매수가 오래 이어질 수 있다는 점을 함께 말한다.",
  "읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 정확히 3줄. 1줄째 지금 흐름, 2줄째 눈여겨볼 가격, 3줄째 최근 신호와 주의점.",
].join("\n");

export async function explainChart(input: { stockName: string; facts: string[] }): Promise<string[]> {
  const prompt = `종목: ${input.stockName}\n\n## 사실 (코드로 계산한 값)\n${input.facts.map((f) => `- ${f}`).join("\n")}\n\n위 사실만으로 3줄 해설을 JSON 으로 써 주세요.`;
  return generateJson(CHART_SYSTEM, prompt, CHART_SCHEMA, (raw) => {
    if (!isObj(raw) || !Array.isArray(raw.lines)) throw new SchemaError("lines");
    const lines = raw.lines.map((l) => str(l, 120)).filter((l): l is string => l !== null).slice(0, 3);
    if (lines.length !== 3) throw new SchemaError("lines 3줄 아님");
    if (!numbersAreGrounded(lines, input.facts)) throw new SchemaError("사실에 없는 숫자");
    return lines;
  });
}

// ─────────────────────────────────────────────────────────────
// ③ 읽기 모드 기사 1건 요약 (사용자가 기사를 열었을 때만, 그 순간의 본문으로)
// ─────────────────────────────────────────────────────────────

const ARTICLE_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      minItems: 2,
      maxItems: 4,
      description: "기사 핵심을 2~4줄로. 각 줄 80자 이내 쉬운 문장",
      items: { type: "STRING" },
    },
  },
  required: ["lines"],
};

const ARTICLE_SYSTEM = [
  "너는 국내 주식을 처음 하는 사람을 위해 뉴스 기사 한 건을 짧게 요약하는 도우미다.",
  "1) 기사 본문에 적힌 내용만 쓴다. 본문에 없는 사실·숫자·전망을 만들지 않는다.",
  "2) 가장 중요한 사실을 첫 줄에, 이어서 배경·숫자·관계자 발언 순으로 2~4줄로 쓴다.",
  "3) 기자나 증권가의 전망·분석은 '~라는 분석이에요'처럼 의견임을 밝힌다.",
  "4) 매수·매도 추천이나 주가 예측을 하지 않는다. 읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 쓴다.",
].join("\n");

const ARTICLE_MAX_CHARS = 6000;

export async function summarizeArticle(input: { title: string; press: string | null; text: string }): Promise<string[]> {
  const body = Array.from(input.text).slice(0, ARTICLE_MAX_CHARS).join("");
  const prompt = `제목: ${input.title}\n언론사: ${input.press ?? "알 수 없음"}\n\n## 본문\n${body}\n\n이 기사를 2~4줄로 요약한 JSON 을 써 주세요.`;
  return generateJson(ARTICLE_SYSTEM, prompt, ARTICLE_SCHEMA, (raw) => {
    if (!isObj(raw) || !Array.isArray(raw.lines)) throw new SchemaError("lines");
    const lines = raw.lines.map((l) => str(l, 110)).filter((l): l is string => l !== null).slice(0, 4);
    if (lines.length < 2) throw new SchemaError("lines 2줄 미만");
    // 본문에 없는 숫자를 지어내면 버리고 다시 요청
    if (!numbersAreGrounded(lines, [input.title, body])) throw new SchemaError("본문에 없는 숫자");
    return lines;
  });
}

// ─────────────────────────────────────────────────────────────
// ④ [Phase 4] 아침 1분 브리핑 — 지표 수치는 코드가 수집, Gemini 는 분위기·요약 문장만
// ─────────────────────────────────────────────────────────────

const MOODS: MoodLevel[] = ["POSITIVE", "NEUTRAL", "CAUTION"];

const BRIEFING_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    mood_level: {
      type: "STRING",
      enum: MOODS,
      description: "오늘 국내 장 시작 전 분위기. POSITIVE=맑음, NEUTRAL=보합, CAUTION=주의",
    },
    mood_one_line: { type: "STRING", description: "오늘 장 분위기 1줄 요약, 45자 이내" },
    fx_summary: { type: "STRING", description: "원/달러 환율 수치를 그대로 넣은 한 줄 해석, 40자 이내" },
    hot_themes: {
      type: "ARRAY",
      items: { type: "STRING" },
      minItems: 3,
      maxItems: 3,
      description: "오늘 주목할 국내 증시 테마 정확히 3개, 각 2~8자 명사 (예: 반도체, 2차전지)",
    },
    detail_bullets: {
      type: "ARRAY",
      items: { type: "STRING" },
      minItems: 3,
      maxItems: 5,
      description: "간밤 핵심 요약 3~5줄, 각 80자 이내",
    },
  },
  required: ["mood_level", "mood_one_line", "fx_summary", "hot_themes", "detail_bullets"],
  propertyOrdering: ["mood_level", "mood_one_line", "fx_summary", "hot_themes", "detail_bullets"],
};

const BRIEFING_SYSTEM = [
  "너는 한국 주식 투자자에게 장 시작 전 아침 1분 브리핑을 써 주는 도우미다.",
  "지수·환율 숫자는 입력의 '지표' 문장에 있는 값만 그대로 옮겨 쓴다. 숫자를 새로 만들거나 반올림해 바꾸지 않는다.",
  "뉴스는 입력으로 받은 제목만 근거로 삼는다. 제목에 없는 사건·수치·전망을 지어내지 않는다.",
  "받지 못한 지표는 언급하지 않는다. 주가를 예측하거나 매수·매도를 권하지 않는다.",
  "mood_level 은 미 증시 등락(특히 필라델피아 반도체)과 환율 흐름, 뉴스 분위기를 함께 보고 정한다.",
  "읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고, 쉬운 존댓말(~해요)이나 짧은 명사형으로 쓴다.",
].join("\n");

export interface BriefingInput {
  briefingDate: string;
  /** 코드로 수집한 지표 사실 문장 */
  indexFacts: string[];
  /** 받지 못한 지표 이름 */
  missing: string[];
  /** 원/달러 종가 (없으면 null) — fx_summary 에 이 숫자가 들어갔는지 확인 */
  fxClose: number | null;
  news: { title: string; press: string; published_at: string }[];
}

export type BriefingText = Pick<
  MorningBriefing,
  "mood_level" | "mood_one_line" | "fx_summary" | "hot_themes" | "detail_bullets"
>;

/** 1385.2 → ["1,385", "1385"] : 정수 부분이 문장에 들어 있는지 확인용 */
function fxTokens(fx: number): string[] {
  const int = Math.trunc(fx);
  return [int.toLocaleString("en-US"), String(int)];
}

export async function generateBriefingText(input: BriefingInput): Promise<BriefingText> {
  const newsLines = input.news.map((n) => `- [${n.press}] ${n.title} (${n.published_at.slice(0, 16).replace("T", " ")} UTC)`);
  const prompt = [
    `브리핑 날짜(한국 시간): ${input.briefingDate}`,
    "",
    "## 지표 (코드로 수집한 실제 값)",
    ...input.indexFacts.map((f) => `- ${f}`),
    ...(input.missing.length ? [`- 받지 못한 지표: ${input.missing.join(", ")}`] : []),
    "",
    "## 간밤 뉴스 제목",
    ...(newsLines.length ? newsLines : ["- (뉴스를 받지 못했어요)"]),
    "",
    "위 지표와 뉴스 제목만으로 아침 브리핑 JSON 을 써 주세요.",
  ].join("\n");
  const facts = [...input.indexFacts, ...input.news.map((n) => n.title), input.briefingDate];

  return generateJson(BRIEFING_SYSTEM, prompt, BRIEFING_SCHEMA, (raw) => {
    if (!isObj(raw)) throw new SchemaError("briefing");
    const mood = raw.mood_level;
    if (typeof mood !== "string" || !MOODS.includes(mood as MoodLevel)) throw new SchemaError("mood_level");
    const one = str(raw.mood_one_line, 45);
    const fx = str(raw.fx_summary, 60);
    if (!one || !fx) throw new SchemaError("mood_one_line/fx_summary");
    if (!Array.isArray(raw.hot_themes) || !Array.isArray(raw.detail_bullets)) throw new SchemaError("arrays");
    const themes = [...new Set(raw.hot_themes.map((t) => str(t, 12)).filter((t): t is string => t !== null))].slice(0, 3);
    const bullets = raw.detail_bullets.map((l) => str(l, 110)).filter((l): l is string => l !== null).slice(0, 5);
    if (themes.length !== 3) throw new SchemaError("hot_themes 3개 아님");
    if (bullets.length < 3) throw new SchemaError("detail_bullets 3줄 미만");
    // 환각 방지: 지표·뉴스 제목에 없는 숫자가 나오면 버리고 다시 요청
    if (!numbersAreGrounded([one, fx, ...themes, ...bullets], facts)) throw new SchemaError("입력에 없는 숫자");
    if (input.fxClose !== null && !fxTokens(input.fxClose).some((t) => fx.includes(t))) {
      throw new SchemaError("fx_summary 에 환율 수치 없음");
    }
    return { mood_level: mood as MoodLevel, mood_one_line: one, fx_summary: fx, hot_themes: themes, detail_bullets: bullets };
  });
}

// ─────────────────────────────────────────────────────────────
// ⑤ [공시·테마 레이더] 새로 걸린 공시·키워드 기사를 한 번에 묶어 1줄씩 (판정·수치는 코드가 이미 계산)
// ─────────────────────────────────────────────────────────────

export type RadarImpactLevel = "POSITIVE" | "CAUTION" | "NEUTRAL";
const RADAR_IMPACTS: RadarImpactLevel[] = ["POSITIVE", "CAUTION", "NEUTRAL"];

const RADAR_DART_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          index: { type: "INTEGER" },
          summary: { type: "STRING", description: "이 공시가 무슨 뜻인지 쉬운 한국어 1문장, 60자 이내" },
          impact: {
            type: "STRING",
            enum: RADAR_IMPACTS,
            description: "단기 영향. POSITIVE=호재, CAUTION=악재주의(주식 수 증가로 몫이 줄어듦·과열 등), NEUTRAL=중립",
          },
        },
        required: ["index", "summary", "impact"],
        propertyOrdering: ["index", "summary", "impact"],
      },
    },
  },
  required: ["items"],
};

const RADAR_DART_SYSTEM = [
  "너는 국내 주식 공시를 주식 초보자에게 한 줄로 쉽게 풀어 주는 도우미다.",
  "각 공시의 '사실' 문장에 있는 숫자·이름·판정만 쓴다. 새로운 숫자, 목표가, 전망을 만들지 않는다.",
  "매수·매도를 권하거나 주가를 예측하지 않는다. 계약·자사주·증자·기술이전이 회사에 어떤 의미인지만 말한다.",
  "제3자배정 유상증자는 누가 투자하는지에 따라 다르지만 주식 수가 늘어 기존 주주 몫이 줄 수 있다는 점을 짚는다.",
  "읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 쓴다.",
].join("\n");

export interface RadarExplainInput {
  index: number;
  stockName: string;
  facts: string[];
}

/** 공시 여러 건을 1번 호출로 해설. 형식이 맞는 건만 돌려줌 (하나도 없으면 오류) */
export async function explainRadarDisclosures(
  items: RadarExplainInput[],
  budgetMs = 15_000,
): Promise<Map<number, { summary: string; impact: RadarImpactLevel }>> {
  const prompt = [
    "## 새로 확인된 공시 (판정과 수치는 코드로 계산한 값)",
    ...items.map((it) => `[${it.index}] ${it.stockName}\n${it.facts.map((f) => `- ${f}`).join("\n")}`),
    "",
    "공시마다 1문장 해설(summary)과 단기 영향(impact)을 JSON 으로 써 주세요.",
  ].join("\n");
  const byIndex = new Map(items.map((it) => [it.index, it]));
  return generateJson(
    RADAR_DART_SYSTEM,
    prompt,
    RADAR_DART_SCHEMA,
    (raw) => {
      if (!isObj(raw) || !Array.isArray(raw.items)) throw new SchemaError("items");
      const out = new Map<number, { summary: string; impact: RadarImpactLevel }>();
      for (const r of raw.items) {
        if (!isObj(r) || typeof r.index !== "number") continue;
        const src = byIndex.get(r.index);
        const summary = str(r.summary, 90);
        if (!src || !summary || !RADAR_IMPACTS.includes(r.impact as RadarImpactLevel)) continue;
        if (!numbersAreGrounded([summary], [...src.facts, src.stockName])) continue;
        out.set(r.index, { summary, impact: r.impact as RadarImpactLevel });
      }
      if (!out.size) throw new SchemaError("쓸 수 있는 해설 없음");
      return out;
    },
    true,
    budgetMs,
    true,
  );
}

const RADAR_NEWS_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          index: { type: "INTEGER" },
          summary: { type: "STRING", description: "이 기사가 국내 증시·관련 종목에 어떤 의미인지 쉬운 한국어 1문장, 60자 이내" },
        },
        required: ["index", "summary"],
        propertyOrdering: ["index", "summary"],
      },
    },
  },
  required: ["items"],
};

const RADAR_NEWS_SYSTEM = [
  "너는 국내 주식 투자자에게 뉴스 제목 한 건이 증시에 어떤 의미인지 한 줄로 알려 주는 도우미다.",
  "기사 제목과 '연관 종목'만 근거로 쓴다. 제목에 없는 숫자·사건·전망을 지어내지 않는다.",
  "매수·매도를 권하거나 주가를 예측하지 않는다. '~와 관련된 종목에 관심이 모일 수 있어요'처럼 관찰 포인트로 말한다.",
  "읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 쓴다.",
].join("\n");

export interface RadarNewsInput {
  index: number;
  keyword: string;
  title: string;
  press: string;
  stocks: string[];
}

export async function summarizeKeywordNews(items: RadarNewsInput[], budgetMs = 20_000): Promise<Map<number, string>> {
  const prompt = [
    "## 기사 목록",
    ...items.map(
      (it) =>
        `[${it.index}] (${it.keyword}) ${it.title} — ${it.press}${it.stocks.length ? ` / 연관 종목: ${it.stocks.join(", ")}` : ""}`,
    ),
    "",
    "기사마다 증시 영향 1문장(summary)을 JSON 으로 써 주세요.",
  ].join("\n");
  const byIndex = new Map(items.map((it) => [it.index, it]));
  return generateJson(
    RADAR_NEWS_SYSTEM,
    prompt,
    RADAR_NEWS_SCHEMA,
    (raw) => {
      if (!isObj(raw) || !Array.isArray(raw.items)) throw new SchemaError("items");
      const out = new Map<number, string>();
      for (const r of raw.items) {
        if (!isObj(r) || typeof r.index !== "number") continue;
        const src = byIndex.get(r.index);
        const summary = str(r.summary, 90);
        if (!src || !summary) continue;
        if (!numbersAreGrounded([summary], [src.title, ...src.stocks])) continue;
        out.set(r.index, summary);
      }
      if (!out.size) throw new SchemaError("쓸 수 있는 요약 없음");
      return out;
    },
    true,
    budgetMs,
    true,
  );
}

// ─────────────────────────────────────────────────────────────
// ⑥ [급등 장대양봉] 여러 종목의 "왜 올랐나"를 1번 호출로 (수치는 코드가 계산, 근거는 기사·공시 제목만)
// ─────────────────────────────────────────────────────────────

export type SurgeBasis = "NEWS" | "DISCLOSURE" | "UNCLEAR";
const SURGE_BASES: SurgeBasis[] = ["NEWS", "DISCLOSURE", "UNCLEAR"];
export type SurgeConfidence = "HIGH" | "LOW";
const SURGE_CONFIDENCES: SurgeConfidence[] = ["HIGH", "LOW"];

const SURGE_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          index: { type: "INTEGER" },
          theme: { type: "STRING", description: "오른 이유를 한마디로, 12자 이내 (예: 2차전지, 실적 발표, 수주 공시)" },
          reason: { type: "STRING", description: "왜 올랐는지 쉬운 한국어 1~2문장, 100자 이내" },
          basis: { type: "STRING", enum: SURGE_BASES, description: "NEWS=기사 근거, DISCLOSURE=공시 근거, UNCLEAR=자료로 확인 안 됨" },
          confidence: {
            type: "STRING",
            enum: SURGE_CONFIDENCES,
            description: "HIGH=당일 주가 기사·공시에 오른 이유가 직접 적혀 있음, LOW=이유를 짐작만 할 수 있음(간접·전망 기사뿐)",
          },
          news_refs: { type: "ARRAY", items: { type: "INTEGER" }, description: "근거로 쓴 기사 번호" },
          dart_refs: { type: "ARRAY", items: { type: "INTEGER" }, description: "근거로 쓴 공시 번호" },
        },
        required: ["index", "theme", "reason", "basis", "confidence", "news_refs", "dart_refs"],
        propertyOrdering: ["index", "theme", "reason", "basis", "confidence", "news_refs", "dart_refs"],
      },
    },
  },
  required: ["items"],
};

const SURGE_SYSTEM = [
  "너는 전 거래일에 크게 오른 국내 주식들이 왜 올랐는지 주식 초보자에게 쉽게 정리해 주는 도우미다.",
  "종목마다 주어진 '사실'(코드가 계산한 주가 수치)과 '기사'·'공시' 제목, '이슈 요약'만 근거로 쓴다. 자료에 없는 사건·숫자·전망을 지어내지 않는다.",
  "기사 앞의 [ ] 안에는 코드가 붙인 표시가 있다. 이유를 고르는 순서:",
  "1) '당일 장중'·'당일 장 마감 뒤' + '주가 기사'(특징주·상한가·급등·순매수 등) 제목에 적힌 원인 (예: '증안펀드·실적에 상한가' → 증안펀드 기대·실적)",
  "2) 급등한 날 나온 공시 (실적·수주·자사주 등)",
  "3) '이슈 요약'(같은 앱이 이 종목 기사를 더 많이 읽고 만든 요약)은 1)·2)를 확인하는 참고로만 쓰고, 근거 번호는 실제 기사·공시 번호로 단다.",
  "'전망·추측' 표시 기사(물음표·가능성·초읽기 등)와 '다른 회사 중심' 기사는 오른 이유로 단정하지 않는다. 그런 기사만 있으면 '~라는 관측도 나와요'처럼 추측임을 밝히고 confidence 를 LOW 로 한다.",
  "'주가 기사'가 수급(외국인·기관 순매수)만 말하면 그 사실을 이유로 쓰되, 다른 기사에 원인이 있으면 함께 쓴다.",
  "당일 주가 기사나 공시에 원인이 직접 적혀 있을 때만 confidence 를 HIGH 로 한다.",
  "기사·공시로 이유를 확인할 수 없으면 basis 를 UNCLEAR 로 하고 reason 에 '기사·공시에서 뚜렷한 이유를 찾지 못했어요'처럼 솔직히 쓴다.",
  "여러 종목이 같은 테마·업종 소식으로 올랐으면 theme 을 똑같은 글자로 맞춘다.",
  "매수·매도를 권하거나 앞으로의 주가를 예측하지 않는다. 읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 쓴다.",
].join("\n");

export interface SurgeExplainInput {
  index: number;
  stockName: string;
  facts: string[];
  /** label: 코드가 붙인 시점·종류 표시 (예: "당일 장중 14:46 · 주가 기사") */
  news: { n: number; title: string; press: string; label: string; reported_by: number; speculative: boolean }[];
  disclosures: { n: number; title: string; date: string }[];
  /** 같은 종목 이슈 탭 AI 요약 (있을 때만) */
  issueSummary?: string | null;
}

export interface SurgeExplainItem {
  theme: string;
  reason: string;
  basis: SurgeBasis;
  confidence: SurgeConfidence;
  news_refs: number[];
  dart_refs: number[];
}


const UNCLEAR_REASON = "기사·공시에서 뚜렷한 이유를 찾지 못했어요.";

export async function explainSurgeReasons(
  baseDate: string,
  stocks: SurgeExplainInput[],
  budgetMs = 40_000,
): Promise<Map<number, SurgeExplainItem>> {
  const prompt = [
    `## ${baseDate} 에 10% 넘게 오르며 장대양봉이 나온 종목`,
    ...stocks.map((s) =>
      [
        `[${s.index}] ${s.stockName}`,
        ...s.facts.map((f) => `- 사실: ${f}`),
        ...(s.news.length
          ? s.news.map((n) => `- 기사 ${n.n} [${n.label}${n.reported_by > 1 ? ` · ${n.reported_by}곳 보도` : ""}]: ${n.title} (${n.press})`)
          : ["- 기사: 없음"]),
        ...(s.disclosures.length ? s.disclosures.map((d) => `- 공시 ${d.n}: ${d.title} (${d.date})`) : ["- 공시: 없음"]),
        ...(s.issueSummary ? [`- 이슈 요약(참고): ${s.issueSummary}`] : []),
      ].join("\n"),
    ),
    "",
    "종목마다 오른 이유(theme, reason, basis, confidence, 근거 번호)를 JSON 으로 써 주세요.",
  ].join("\n");
  const byIndex = new Map(stocks.map((s) => [s.index, s]));

  return generateJson(
    SURGE_SYSTEM,
    prompt,
    SURGE_SCHEMA,
    (raw) => {
      if (!isObj(raw) || !Array.isArray(raw.items)) throw new SchemaError("items");
      const items = new Map<number, SurgeExplainItem>();
      for (const r of raw.items) {
        if (!isObj(r) || typeof r.index !== "number") continue;
        const src = byIndex.get(r.index);
        if (!src) continue;
        const theme = str(r.theme, 14);
        let reason = str(r.reason, 130);
        let basis: SurgeBasis = SURGE_BASES.includes(r.basis as SurgeBasis) ? (r.basis as SurgeBasis) : "UNCLEAR";
        const news_refs = intList(r.news_refs, new Set(src.news.map((n) => n.n)));
        const dart_refs = intList(r.dart_refs, new Set(src.disclosures.map((d) => d.n)));
        const grounds = [
          src.stockName,
          ...src.facts,
          ...src.news.map((n) => n.title),
          ...src.disclosures.map((d) => d.title),
          ...(src.issueSummary ? [src.issueSummary] : []),
        ];
        // 근거 번호가 하나도 없거나, 자료에 없는 숫자를 쓰면 이유를 믿지 않음
        if (!reason || !numbersAreGrounded([reason], grounds) || (basis !== "UNCLEAR" && !news_refs.length && !dart_refs.length)) {
          basis = "UNCLEAR";
          reason = UNCLEAR_REASON;
        }
        // 근거가 전망·추측·다른 회사 기사뿐이면 코드가 "추정"으로 낮춤 (AI 가 HIGH 라고 해도)
        const onlySpeculative =
          !dart_refs.length && news_refs.length > 0 && news_refs.every((n) => src.news.find((x) => x.n === n)?.speculative);
        const confidence: SurgeConfidence =
          basis === "UNCLEAR" || onlySpeculative || r.confidence !== "HIGH" ? "LOW" : "HIGH";
        items.set(r.index, {
          theme: basis === "UNCLEAR" ? "이유 확인 어려움" : (theme ?? "기타"),
          reason,
          basis,
          confidence,
          news_refs: basis === "UNCLEAR" ? [] : news_refs,
          dart_refs: basis === "UNCLEAR" ? [] : dart_refs,
        });
      }
      if (!items.size) throw new SchemaError("쓸 수 있는 이유 없음");
      return items;
    },
    false,
    budgetMs,
  );
}

// ─────────────────────────────────────────────────────────────
// ⑨ [오늘의 후보] 감별기 브리핑 — 종목은 코드가 고르고, Gemini 는 배경·주의점 문장만 (1회 호출)
// ─────────────────────────────────────────────────────────────

const SCREENER_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    flow_summary: {
      type: "STRING",
      description: "최근 자금이 어느 테마에서 어느 테마로 옮겨 가는지, 주도 테마가 얼마나 지쳤는지 쉬운 한국어 2~3문장, 220자 이내",
    },
    emerging_keywords: {
      type: "ARRAY",
      items: { type: "STRING" },
      maxItems: 3,
      description: "기사 제목에 실제로 나온 낱말 중, 테마 목록에는 없는 새 재료 키워드 (없으면 빈 배열). 각 12자 이내",
    },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          index: { type: "INTEGER" },
          reason: { type: "STRING", description: "통계 수치와 회사 고유 재료(기사)를 이어 왜 후보에 올랐는지 1~2문장, 120자 이내" },
          cautions: {
            type: "ARRAY",
            items: { type: "STRING" },
            minItems: 1,
            maxItems: 3,
            description: "들어가기 전에 보고 빠질지 판단할 위험 근거 1~3줄, 각 80자 이내. 반드시 1줄 이상",
          },
        },
        required: ["index", "reason", "cautions"],
        propertyOrdering: ["index", "reason", "cautions"],
      },
    },
  },
  required: ["flow_summary", "emerging_keywords", "items"],
  propertyOrdering: ["flow_summary", "emerging_keywords", "items"],
};

const SCREENER_SYSTEM = [
  "너는 주식 1차 감별기의 결과를 주식 초보자에게 설명하는 도우미다. 오를 종목을 맞히거나 추천하지 않는다.",
  "종목은 이미 코드가 통계로 골랐다. 새 종목을 더하거나 빼지 않고, 주어진 종목만 설명한다.",
  "입력의 '사실'·'테마 흐름'·'시장 신호등'·'기사' 제목에 있는 숫자와 내용만 쓴다. 입력에 없는 숫자·사건·전망을 만들지 않는다.",
  "대통령·정치인·관세·금리 같은 거시 이야기는 쓰지 않고, 회사 고유 재료(실적·수주·계약·리포트)와 숫자에 집중한다.",
  "reason 은 통계(거래대금·거래량·테마 단계·실적)와 기사 속 회사 재료를 이어 쓴다. 기사가 없으면 통계만으로 쓴다.",
  "cautions 는 반드시 1줄 이상 쓴다: 단기 과열(거래량 폭증·이격·윗꼬리·누적 상승), 테마 피로, 실적 약점, 시장 신호등처럼 '보고 빠질지 판단할 근거'를 구체적으로.",
  "매수·매도를 권하지 않는다. 읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고 쉬운 존댓말(~해요)로 쓴다.",
].join("\n");

export interface ScreenerExplainItem {
  index: number;
  stockName: string;
  facts: string[];
  news: { title: string; press: string; date: string }[];
}

export interface ScreenerExplainInput {
  tradeDate: string;
  marketFacts: string[];
  themeFacts: string[];
  themeNames: string[];
  items: ScreenerExplainItem[];
}

export interface ScreenerExplainOutput {
  flow_summary: string | null;
  emerging_keywords: string[];
  items: Map<number, { reason: string | null; cautions: string[] }>;
}

export async function explainScreener(input: ScreenerExplainInput, budgetMs = 60_000): Promise<ScreenerExplainOutput> {
  const prompt = [
    `## ${input.tradeDate} 장 마감 기준 감별 결과`,
    "### 시장 신호등",
    ...input.marketFacts.map((f) => `- ${f}`),
    "### 최근 테마 흐름 (점수 상위, 코드 판정)",
    ...(input.themeFacts.length ? input.themeFacts.map((f) => `- ${f}`) : ["- (기록 없음)"]),
    "### 감별기가 고른 종목",
    ...input.items.map((it) =>
      [
        `[${it.index}] ${it.stockName}`,
        ...it.facts.map((f) => `- 사실: ${f}`),
        ...(it.news.length ? it.news.map((n) => `- 기사: ${n.title} (${n.press}, ${n.date})`) : ["- 기사: 없음"]),
      ].join("\n"),
    ),
    "",
    "flow_summary, emerging_keywords, 종목별 reason·cautions 를 JSON 으로 써 주세요.",
  ].join("\n");
  const byIndex = new Map(input.items.map((it) => [it.index, it]));
  const common = [...input.marketFacts, ...input.themeFacts];
  const allTitles = input.items.flatMap((it) => it.news.map((n) => n.title));
  const themeNames = input.themeNames.map((t) => t.replace(/\s+/g, ""));

  return generateJson(
    SCREENER_SYSTEM,
    prompt,
    SCREENER_SCHEMA,
    (raw) => {
      if (!isObj(raw) || !Array.isArray(raw.items)) throw new SchemaError("items");
      let flow = str(raw.flow_summary, 260);
      if (flow && !numbersAreGrounded([flow], common)) flow = null;
      const emerging = (Array.isArray(raw.emerging_keywords) ? raw.emerging_keywords : [])
        .map((k) => str(k, 14))
        .filter((k): k is string => !!k && allTitles.some((t) => t.includes(k)) && !themeNames.some((t) => t.includes(k.replace(/\s+/g, ""))))
        .slice(0, 3);
      const items = new Map<number, { reason: string | null; cautions: string[] }>();
      for (const r of raw.items) {
        if (!isObj(r) || typeof r.index !== "number") continue;
        const src = byIndex.get(r.index);
        if (!src) continue;
        const grounds = [src.stockName, ...src.facts, ...src.news.map((n) => n.title), ...common];
        let reason = str(r.reason, 160);
        if (reason && !numbersAreGrounded([reason], grounds)) reason = null;
        const cautions = (Array.isArray(r.cautions) ? r.cautions : [])
          .map((c) => str(c, 110))
          .filter((c): c is string => !!c && numbersAreGrounded([c], grounds))
          .slice(0, 3);
        items.set(r.index, { reason, cautions });
      }
      if (!items.size && !flow) throw new SchemaError("쓸 수 있는 문장 없음");
      return { flow_summary: flow, emerging_keywords: emerging, items };
    },
    false,
    budgetMs,
  );
}

// ─────────────────────────────────────────────────────────────
// ⑧ [새 기능 공지] 전날 합쳐진 변경 → 사용자용 짧은 공지 (종류 나누기는 코드, Gemini 는 문장만)
// ─────────────────────────────────────────────────────────────

export interface ReleaseNotesInput {
  features: { scope: string | null; summary: string; body: string }[];
  fixes: { scope: string | null; summary: string }[];
}

export interface ReleaseNotesText {
  features: { title: string; text: string }[];
  fixes: string[];
}

const RELEASE_FIX_MAX = 5;

const RELEASE_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    features: {
      type: "ARRAY",
      minItems: 1,
      description: "새 기능 목록. 같은 기능을 이어서 손본 변경은 하나로 합친다",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING", description: "기능 이름, 20자 이내 (예: 급등 장대양봉 탭)" },
          text: { type: "STRING", description: "어디서 무엇을 할 수 있게 됐는지 1~2문장, 90자 이내" },
        },
        required: ["title", "text"],
        propertyOrdering: ["title", "text"],
      },
    },
    fixes: {
      type: "ARRAY",
      maxItems: RELEASE_FIX_MAX,
      description: "자잘한 수정. 비슷한 것은 합쳐 최대 5줄, 각 60자 이내. 입력에 수정이 없으면 빈 배열",
      items: { type: "STRING" },
    },
  },
  required: ["features", "fixes"],
  propertyOrdering: ["features", "fixes"],
};

const RELEASE_SYSTEM = [
  "너는 주식 도우미 웹앱의 '새로 추가된 기능' 공지를 쓰는 도우미다. 읽는 사람은 개발자가 아닌 앱 사용자다.",
  "입력은 개발 기록(커밋 제목·설명)이다. 사용자가 화면에서 알아챌 수 있는 변화만, 아주 짧게 쓴다. 너무 자세히 쓰지 않는다.",
  "같은 기능을 여러 번 이어서 손본 기록은 하나의 기능으로 합친다. 기능이 화면 어디(탭·버튼 이름)에 있는지 알 수 있으면 함께 말한다.",
  "코드·파일·라이브러리·모델 이름, PR 번호, 영어 개발 용어(refactor, API 등)는 쓰지 않는다.",
  "입력에 없는 기능·숫자를 지어내지 않는다. 주가 예측이나 매수·매도 권유를 하지 않는다.",
  "읽는 사람을 나이나 호칭(어르신 등)으로 부르지 않고, 쉬운 존댓말(~해요)로 쓴다.",
].join("\n");

function changeLine(c: { scope: string | null; summary: string }): string {
  return c.scope ? `[${c.scope}] ${c.summary}` : c.summary;
}

export async function summarizeReleaseNotes(input: ReleaseNotesInput): Promise<ReleaseNotesText> {
  const featureLines = input.features.map((f, i) => `${i + 1}. ${changeLine(f)}${f.body ? `\n   설명: ${f.body}` : ""}`);
  const fixLines = input.fixes.map((f) => `- ${changeLine(f)}`);
  const prompt = [
    "## 새 기능 기록",
    featureLines.join("\n"),
    "",
    "## 수정 기록",
    fixLines.length ? fixLines.join("\n") : "(없음)",
    "",
    "위 기록으로 공지 JSON 을 써 주세요.",
  ].join("\n");
  const facts = [...featureLines, ...fixLines];

  return generateJson(
    RELEASE_SYSTEM,
    prompt,
    RELEASE_SCHEMA,
    (raw) => {
      if (!isObj(raw) || !Array.isArray(raw.features) || !Array.isArray(raw.fixes)) throw new SchemaError("features/fixes");
      const features = raw.features
        .filter(isObj)
        .map((f) => ({ title: str(f.title, 24), text: str(f.text, 110) }))
        .filter((f): f is { title: string; text: string } => f.title !== null && f.text !== null);
      if (features.length < 1 || features.length > input.features.length) throw new SchemaError("features 개수");
      const fixes = input.fixes.length
        ? raw.fixes.map((l) => str(l, 80)).filter((l): l is string => l !== null).slice(0, RELEASE_FIX_MAX)
        : [];
      if (input.fixes.length && !fixes.length) throw new SchemaError("fixes 비어 있음");
      const lines = [...features.flatMap((f) => [f.title, f.text]), ...fixes];
      if (!numbersAreGrounded(lines, facts)) throw new SchemaError("기록에 없는 숫자");
      return { features, fixes };
    },
    true,
  );
}
