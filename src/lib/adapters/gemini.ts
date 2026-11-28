import "server-only";
import type { MorningBriefing, RiskLevel, SentimentBadge } from "@/types";
import { NotImplementedError } from "./notImplemented";
import { geminiApiKey, geminiModel } from "./env";
import { UpstreamError, fetchWithTimeout } from "./upstream";

/**
 * [Phase 2] Gemini 어댑터 (Structured JSON Output + 코드 스키마 검증).
 * 환각 방지: Gemini 는 텍스트 요약·분류·쉬운 풀이만 담당하고, 모든 수치는 코드로 계산합니다.
 * 모델명은 GEMINI_MODEL (기본 gemini-2.5-flash).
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

async function callGeminiOnce(system: string, prompt: string, schema: Schema): Promise<unknown> {
  const key = geminiApiKey();
  if (!key) {
    throw new UpstreamError("gemini", "missing_key", "Gemini 키(GEMINI_API_KEY)가 설정되지 않아 AI 요약 대신 기본 정리를 보여드려요.");
  }
  const res = await fetchWithTimeout(
    "gemini",
    `${API_BASE}/${geminiModel()}:generateContent`,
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
        },
      }),
    },
    25_000,
  );

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(body)) {
      throw new UpstreamError("gemini", "missing_key", "Gemini 키가 올바르지 않아 AI 요약 대신 기본 정리를 보여드려요.");
    }
    if (res.status === 403) {
      throw new UpstreamError("gemini", "missing_key", "Gemini 키에 이 모델 사용 권한이 없어 AI 요약 대신 기본 정리를 보여드려요.");
    }
    if (res.status === 404) {
      throw new UpstreamError("gemini", "error", `Gemini 모델(${geminiModel()})을 찾을 수 없어요. GEMINI_MODEL 값을 확인해 주세요.`);
    }
    if (res.status === 429) {
      throw new UpstreamError("gemini", "error", "Gemini 무료 사용 한도를 잠시 넘었어요. 몇 분 뒤 새로고침하면 AI 요약이 나와요.");
    }
    throw new UpstreamError("gemini", "error", `Gemini 서버 응답 오류(${res.status})로 AI 요약을 건너뛰었어요.`);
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

/** 호출 + 스키마 검증. 형식이 틀리면 1회 재시도, 서버 일시 오류(5xx)도 1회 재시도 */
async function generateJson<T>(
  system: string,
  prompt: string,
  schema: Schema,
  validate: (raw: unknown) => T,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return validate(await callGeminiOnce(system, prompt, schema));
    } catch (err) {
      lastErr = err;
      const retryable =
        err instanceof SchemaError ||
        (err instanceof UpstreamError && err.kind === "error" && /서버 응답 오류\(5\d\d\)|응답이 늦어/.test(err.message));
      if (!retryable) break;
    }
  }
  if (lastErr instanceof SchemaError) {
    throw new UpstreamError("gemini", "error", "Gemini 응답 형식이 맞지 않아 기본 정리를 보여드려요.");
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

const SENTIMENTS: SentimentBadge[] = ["POSITIVE", "DANGER", "NEUTRAL"];
const RISKS: RiskLevel[] = ["POSITIVE", "DANGER", "NEUTRAL"];

// ─────────────────────────────────────────────────────────────
// ① 이슈·공시 요약
// ─────────────────────────────────────────────────────────────

export interface IssueSummaryInput {
  stockName: string;
  stockCode: string;
  news: { title: string; description: string; press: string; published_at: string }[];
  disclosures: { index: number; title: string; date: string }[];
}

export interface IssueSummaryOutput {
  sentiment_badge: SentimentBadge;
  one_line_summary: string;
  three_line_reasons: string[];
  dart_alerts: { index: number; easy_explanation: string; risk_level: RiskLevel }[];
}

const ISSUE_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    sentiment_badge: {
      type: "STRING",
      enum: SENTIMENTS,
      description: "POSITIVE=호재, DANGER=악재 주의, NEUTRAL=뚜렷한 재료 없는 단순 수급",
    },
    one_line_summary: { type: "STRING", description: "주가 변동 핵심 원인, 40자 이내 한국어 한 문장" },
    three_line_reasons: {
      type: "ARRAY",
      items: { type: "STRING" },
      minItems: 3,
      maxItems: 3,
      description: "상세 원인 3줄, 각 60자 이내",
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
  required: ["sentiment_badge", "one_line_summary", "three_line_reasons", "dart_alerts"],
  propertyOrdering: ["sentiment_badge", "one_line_summary", "three_line_reasons", "dart_alerts"],
};

const ISSUE_SYSTEM = [
  "너는 국내 주식 초보 어르신을 돕는 뉴스·공시 요약 도우미다.",
  "규칙:",
  "1) 입력으로 받은 뉴스와 공시에 적힌 내용만 사용한다. 입력에 없는 사실, 숫자, 주가, 목표가는 절대 만들지 않는다.",
  "2) 매수·매도 추천이나 주가 예측을 하지 않는다.",
  "3) 해당 종목과 무관한 기사는 무시한다.",
  "4) 쉬운 한국어 존댓말(~해요)로, 전문용어는 풀어서 쓴다.",
  "5) one_line_summary 는 40자 이내, three_line_reasons 는 정확히 3개.",
  "6) dart_alerts 는 입력 공시 번호(index)마다 하나씩, 공시가 없으면 빈 배열.",
  "7) 뚜렷한 호재·악재가 없으면 sentiment_badge 는 NEUTRAL.",
].join("\n");

function validateIssue(raw: unknown, input: IssueSummaryInput): IssueSummaryOutput {
  if (!isObj(raw)) throw new SchemaError("객체 아님");
  const sentiment = raw.sentiment_badge;
  if (typeof sentiment !== "string" || !SENTIMENTS.includes(sentiment as SentimentBadge)) {
    throw new SchemaError("sentiment_badge");
  }
  const one = str(raw.one_line_summary, 40);
  if (!one) throw new SchemaError("one_line_summary");
  const reasons = Array.isArray(raw.three_line_reasons)
    ? raw.three_line_reasons.map((r) => str(r, 80)).filter((r): r is string => r !== null).slice(0, 3)
    : [];
  if (reasons.length === 0) throw new SchemaError("three_line_reasons");

  const valid = new Set(input.disclosures.map((d) => d.index));
  const seen = new Set<number>();
  const alerts: IssueSummaryOutput["dart_alerts"] = [];
  for (const a of Array.isArray(raw.dart_alerts) ? raw.dart_alerts : []) {
    if (!isObj(a)) continue;
    const idx = typeof a.index === "number" ? Math.trunc(a.index) : Number.NaN;
    const exp = str(a.easy_explanation, 90);
    const risk = typeof a.risk_level === "string" && RISKS.includes(a.risk_level as RiskLevel) ? (a.risk_level as RiskLevel) : null;
    if (!valid.has(idx) || seen.has(idx) || !exp || !risk) continue;
    seen.add(idx);
    alerts.push({ index: idx, easy_explanation: exp, risk_level: risk });
  }
  return { sentiment_badge: sentiment as SentimentBadge, one_line_summary: one, three_line_reasons: reasons, dart_alerts: alerts };
}

export async function summarizeIssue(input: IssueSummaryInput): Promise<IssueSummaryOutput> {
  const newsText = input.news.length
    ? input.news
        .map((n, i) => `[뉴스${i + 1}] (${n.published_at.slice(0, 16).replace("T", " ")} UTC, ${n.press}) ${n.title}\n  ${n.description}`)
        .join("\n")
    : "(최근 뉴스 없음)";
  const dartText = input.disclosures.length
    ? input.disclosures.map((d) => `[공시${d.index}] (${d.date}) ${d.title}`).join("\n")
    : "(최근 7일 공시 없음)";
  const prompt = `종목: ${input.stockName} (${input.stockCode})\n\n## 최근 뉴스\n${newsText}\n\n## 최근 7일 DART 공시\n${dartText}\n\n위 자료만 보고 JSON 으로 정리해 주세요.`;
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
  "너는 재무제표를 어르신께 쉽게 설명하는 도우미다.",
  "입력으로 받은 '사실' 문장에 있는 숫자와 판정만 사용한다. 새로운 숫자, 비율, 전망을 만들지 않는다.",
  "신호등 등급을 바꾸거나 반박하지 않는다. 매수·매도 추천을 하지 않는다.",
  "쉬운 존댓말(~해요)로 정확히 2줄. 1줄째는 전체 상태, 2줄째는 가장 눈여겨볼 점.",
].join("\n");

/** 해설에 나온 숫자가 모두 사실 문장에 있는지 확인 (작은 정수 1~10 은 허용) */
export function numbersAreGrounded(lines: string[], facts: string[]): boolean {
  const factText = facts.join(" ").replace(/,/g, "");
  const nums = lines.join(" ").replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? [];
  return nums.every((n) => (Number(n) <= 10 && Number.isInteger(Number(n))) || factText.includes(n));
}

export async function explainFinancials(input: { stockName: string; facts: string[] }): Promise<string[]> {
  const prompt = `종목: ${input.stockName}\n\n## 사실 (코드로 계산한 값)\n${input.facts.map((f) => `- ${f}`).join("\n")}\n\n위 사실만으로 2줄 해설을 JSON 으로 써 주세요.`;
  return generateJson(FIN_SYSTEM, prompt, FIN_SCHEMA, (raw) => {
    if (!isObj(raw) || !Array.isArray(raw.lines)) throw new SchemaError("lines");
    const lines = raw.lines.map((l) => str(l, 90)).filter((l): l is string => l !== null).slice(0, 2);
    if (lines.length !== 2) throw new SchemaError("lines 2줄 아님");
    if (!numbersAreGrounded(lines, input.facts)) throw new SchemaError("사실에 없는 숫자");
    return lines;
  });
}

// ─────────────────────────────────────────────────────────────
// [Phase 4] 아침 브리핑 — 아직 구현하지 않음
// ─────────────────────────────────────────────────────────────

export async function generateBriefing(): Promise<MorningBriefing> {
  throw new NotImplementedError("Gemini 아침 브리핑", 4);
}
