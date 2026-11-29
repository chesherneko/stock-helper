"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isValidSupabaseUrl, supabaseAnonKey, supabaseUrl } from "./env";

/**
 * 브라우저용 Supabase 클라이언트 (anon 키, RLS 적용).
 * 지금은 모든 데이터 접근을 API Route(서버, service role 키)로 처리하므로 쓰는 곳이 없습니다.
 * 나중에 실시간 구독 등이 필요할 때를 위해 남겨 둡니다. 키가 없으면 null.
 */
let cached: SupabaseClient | null | undefined;

export function getSupabaseBrowser(): SupabaseClient | null {
  if (cached !== undefined) return cached;
  if (!isValidSupabaseUrl(supabaseUrl) || !supabaseAnonKey) {
    cached = null;
    return cached;
  }
  cached = createClient(supabaseUrl, supabaseAnonKey);
  return cached;
}
