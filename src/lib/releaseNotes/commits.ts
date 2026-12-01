import type { ReleaseNote, ReleaseNoteFeature } from "@/types";
import { kstDate } from "@/lib/time/kst";

/**
 * [새 기능 공지] git 기록 → 공지 재료 (순수 함수, 서버·테스트 공용).
 * 커밋 제목이 `feat(범위): 내용 (#12)` 꼴이므로 종류 나누기는 코드가 하고, Gemini 는 문장만 다듬습니다.
 *  - feat           → 새 기능
 *  - fix, perf      → 자잘한 수정 (공지 맨 아래 한데 모음)
 *  - refactor 등    → 화면에서 달라지는 게 없어 뺌
 *  - 접두어 없음     → 자잘한 수정으로 취급
 */

export interface RawCommit {
  sha: string;
  /** 커밋 시각 (ISO) — squash 합치기면 PR 이 main 에 들어간 시각 */
  committed_at: string;
  subject: string;
  body: string;
}

export type ChangeKind = "feature" | "fix";

export interface ClassifiedChange {
  kind: ChangeKind;
  /** 괄호 안 범위 (예: "급등 장대양봉"), 없으면 null */
  scope: string | null;
  /** 접두어·PR 번호를 뗀 제목 */
  summary: string;
  pr: number | null;
  /** 본문에서 꼬리말(Co-Authored-By 등)·링크를 뺀 앞부분 */
  body: string;
}

/** git log --format 에서 쓰는 구분자 (필드 \x1f, 커밋 \x1e) */
export const GIT_LOG_FORMAT = "%H%x1f%cI%x1f%s%x1f%b%x1e";

export function parseGitLog(text: string): RawCommit[] {
  return text
    .split("\x1e")
    .map((chunk) => chunk.replace(/^\s+/, ""))
    .filter(Boolean)
    .map((chunk) => {
      const [sha = "", committed_at = "", subject = "", body = ""] = chunk.split("\x1f");
      return { sha: sha.trim(), committed_at: committed_at.trim(), subject: subject.trim(), body: body.trim() };
    })
    .filter((c) => c.sha && c.subject);
}

const CONVENTIONAL = /^([a-z]+)(?:\(([^)]*)\))?!?:\s*(.+)$/i;
const FEATURE_TYPES = new Set(["feat"]);
const FIX_TYPES = new Set(["fix", "perf"]);
const BODY_MAX = 400;

function cleanBody(body: string): string {
  const lines = body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^[\w-]+:\s/.test(l) && !/https?:\/\//.test(l) && !/^-{3,}$/.test(l));
  const text = lines.join(" ").replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  return chars.length > BODY_MAX ? chars.slice(0, BODY_MAX).join("") + "…" : text;
}

export function classifyCommit(c: RawCommit): ClassifiedChange | null {
  const subject = c.subject.trim();
  if (/^Merge (pull request|branch|remote-tracking)/i.test(subject)) return null;

  const prMatch = subject.match(/\s*\(#(\d+)\)\s*$/);
  const pr = prMatch ? Number(prMatch[1]) : null;
  const title = prMatch ? subject.slice(0, prMatch.index).trim() : subject;

  const m = title.match(CONVENTIONAL);
  let kind: ChangeKind | null = "fix";
  let scope: string | null = null;
  let summary = title;
  if (m) {
    const type = m[1].toLowerCase();
    kind = FEATURE_TYPES.has(type) ? "feature" : FIX_TYPES.has(type) ? "fix" : null;
    scope = m[2]?.trim() || null;
    summary = m[3].trim();
  }
  if (!kind || !summary) return null;
  return { kind, scope, summary, pr, body: cleanBody(c.body) };
}

export function classifyCommits(commits: RawCommit[]): { features: ClassifiedChange[]; fixes: ClassifiedChange[] } {
  const features: ClassifiedChange[] = [];
  const fixes: ClassifiedChange[] = [];
  // git log 는 최신순 → 공지는 먼저 들어온 것부터
  for (const c of [...commits].reverse()) {
    const r = classifyCommit(c);
    if (r?.kind === "feature") features.push(r);
    else if (r?.kind === "fix") fixes.push(r);
  }
  return { features, fixes };
}

// ─────────────────────────────────────────────────────────────
// 모으는 기간: 지난 공지가 끝난 시각 ~ 오늘 08:00 KST
// ─────────────────────────────────────────────────────────────

export const NOTICE_HOUR_KST = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
/** 오래 쉬었어도 최근 7일 것만 모음 */
const MAX_LOOKBACK_MS = 7 * DAY_MS;

export interface NoticeWindow {
  noticeDate: string;
  since: Date;
  until: Date;
}

/**
 * @param prevUntil 오늘 이전 공지 기록의 until_at (없으면 null → 24시간 전부터)
 * 08:00 전에 손으로 돌리면 지금까지만 모으고, 그날 다시 돌리면 같은 시작점으로 다시 만들어 덮어씁니다.
 */
export function noticeWindow(now: Date, prevUntil: Date | null): NoticeWindow {
  const noticeDate = kstDate(now);
  const boundary = new Date(`${noticeDate}T${String(NOTICE_HOUR_KST).padStart(2, "0")}:00:00+09:00`);
  const until = now < boundary ? now : boundary;
  const floor = new Date(until.getTime() - MAX_LOOKBACK_MS);
  let since = prevUntil && prevUntil < until ? prevUntil : new Date(until.getTime() - DAY_MS);
  if (since < floor) since = floor;
  return { noticeDate, since, until };
}

// ─────────────────────────────────────────────────────────────
// Gemini 없이 만드는 기본 정리
// ─────────────────────────────────────────────────────────────

const FALLBACK_FIX_MAX = 5;

export function fallbackNoteText(features: ClassifiedChange[], fixes: ClassifiedChange[]): {
  features: ReleaseNoteFeature[];
  fixes: string[];
} {
  const lines = fixes.map((f) => (f.scope ? `${f.scope}: ${f.summary}` : f.summary));
  const shown = lines.slice(0, FALLBACK_FIX_MAX);
  if (lines.length > shown.length) shown.push(`그 밖에 ${lines.length - shown.length}건을 고쳤어요.`);
  return {
    features: features.map((f) => ({ title: f.scope ?? "새 기능", text: f.summary })),
    fixes: shown,
  };
}

// ─────────────────────────────────────────────────────────────
// 저장 형식 검사 (DB payload → 화면)
// ─────────────────────────────────────────────────────────────

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function parseStoredNote(payload: unknown, noticeDate: string): ReleaseNote | null {
  if (!isObj(payload) || !Array.isArray(payload.features)) return null;
  const features = payload.features
    .filter(isObj)
    .map((f) => ({ title: String(f.title ?? "").trim(), text: String(f.text ?? "").trim() }))
    .filter((f) => f.title && f.text);
  if (!features.length) return null;
  const fixes = Array.isArray(payload.fixes)
    ? payload.fixes.map((f) => String(f ?? "").trim()).filter(Boolean)
    : [];
  return { notice_date: noticeDate, features, fixes, ai_generated: payload.ai_generated === true };
}
