import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isValidSupabaseUrl, supabaseUrl } from "./env";

/**
 * 서버 전용 Supabase 클라이언트 (service_role 키 사용, RLS 우회).
 * API Route 에서만 import 하세요. 키가 없으면 null 을 반환하며,
 * 호출 측(repo 레이어)은 null 일 때 인메모리 데모 저장소로 폴백합니다.
 */
let cached: SupabaseClient | null | undefined;

export function getSupabaseServer(): SupabaseClient | null {
  if (cached !== undefined) return cached;

  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!isValidSupabaseUrl(supabaseUrl) || !serviceKey) {
    if (process.env.NODE_ENV !== "test") {
      console.warn(
        "[supabase] NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 비어 있어 데모(인메모리) 모드로 동작합니다.",
      );
    }
    cached = null;
    return cached;
  }

  cached = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseServer() !== null;
}
