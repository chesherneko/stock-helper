"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isValidSupabaseUrl, supabaseAnonKey, supabaseUrl } from "./env";

/**
 * 브라우저용 Supabase 클라이언트 (anon 키, RLS 적용).
 * Phase 1 에서는 모든 데이터 접근을 API Route 로 처리하므로 직접 쓰지 않지만,
 * 이후 실시간 구독 등을 위해 준비해 둡니다. 키가 없으면 null.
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
