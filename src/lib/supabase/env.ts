/**
 * Supabase 환경 변수 판별.
 * 값이 비어 있거나 예시 값 그대로면 "미설정"으로 보고 데모(인메모리) 모드로 동작합니다.
 */
function clean(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s || s.includes("your-") || s === "undefined") return null;
  return s;
}

export const supabaseUrl = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
export const supabaseAnonKey = clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export function isValidSupabaseUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
