/**
 * Phase 2 외부 API 키 판별.
 * 값이 비어 있거나 예시 값 그대로면 "미설정"으로 보고, 호출 측은 키 없이 가능한 부분 결과만 돌려줍니다.
 */
function clean(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s || s.includes("your-") || s === "undefined" || s === "null") return null;
  return s;
}

export function dartApiKey(): string | null {
  return clean(process.env.OPENDART_API_KEY);
}

export function geminiApiKey(): string | null {
  return geminiApiKeys()[0] ?? null;
}

/**
 * Gemini 키 목록 (앞에서부터 우선). GEMINI_API_KEY 가 1번(내 키),
 * 예비 키는 GEMINI_API_KEY_2, GEMINI_API_KEY_3 … 순서로 넣는다. 같은 키가 겹치면 한 번만 쓴다.
 */
export function geminiApiKeys(): string[] {
  const keys = [clean(process.env.GEMINI_API_KEY)];
  for (let i = 2; i <= 5; i++) keys.push(clean(process.env[`GEMINI_API_KEY_${i}`]));
  return [...new Set(keys.filter((k): k is string => k !== null))];
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";

export function geminiModel(): string {
  const m = clean(process.env.GEMINI_MODEL);
  // 모델명은 URL 경로에 들어가므로 허용 문자만 통과
  return m && /^[A-Za-z0-9._-]+$/.test(m) ? m : DEFAULT_GEMINI_MODEL;
}

/** 기본 모델이 계속 실패(429·5xx)할 때 한 번 더 시도할 대체 모델. "none" 이면 사용 안 함 */
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";

export function geminiFallbackModel(): string | null {
  const m = clean(process.env.GEMINI_FALLBACK_MODEL);
  if (m === "none") return null;
  return m && /^[A-Za-z0-9._-]+$/.test(m) ? m : DEFAULT_GEMINI_FALLBACK_MODEL;
}
