import { cleanEnv } from "@/lib/adapters/env";

/**
 * Supabase 환경 변수 판별.
 * 값이 비어 있거나 예시 값 그대로면 "미설정"으로 보고 데모(인메모리) 모드로 동작합니다.
 * (모든 데이터 접근은 서버 API Route 가 service role 키로 하므로 브라우저용 anon 키는 코드에서 읽지 않습니다.)
 */
export const supabaseUrl = cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL);

export function isValidSupabaseUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
