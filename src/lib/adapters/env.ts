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

export function naverCredentials(): { id: string; secret: string } | null {
  const id = clean(process.env.NAVER_CLIENT_ID);
  const secret = clean(process.env.NAVER_CLIENT_SECRET);
  return id && secret ? { id, secret } : null;
}

export function geminiApiKey(): string | null {
  return clean(process.env.GEMINI_API_KEY);
}

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export function geminiModel(): string {
  const m = clean(process.env.GEMINI_MODEL);
  // 모델명은 URL 경로에 들어가므로 허용 문자만 통과
  return m && /^[A-Za-z0-9._-]+$/.test(m) ? m : DEFAULT_GEMINI_MODEL;
}
