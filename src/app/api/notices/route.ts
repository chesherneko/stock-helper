import { NextResponse } from "next/server";
import type { ReleaseNote, ReleaseNotesResponse } from "@/types";
import { getSupabaseServer } from "@/lib/supabase/server";
import { kstDate } from "@/lib/time/kst";
import { parseStoredNote } from "@/lib/releaseNotes/commits";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const LOOKBACK_DAYS = 7;

/**
 * [새 기능 공지] GET /api/notices
 * 최근 7일 안에 새 기능이 있던 날의 공지를 최신순으로 돌려줍니다.
 * 이미 본 공지 거르기는 화면이 기기의 "마지막으로 본 공지 날짜"로 합니다.
 * 공지는 덤이라 Supabase 가 없거나 조회에 실패해도 오류 대신 빈 목록을 돌려줍니다.
 */
export async function GET() {
  const empty: ReleaseNotesResponse = { notes: [] };
  const db = getSupabaseServer();
  if (!db) return NextResponse.json(empty, { headers: NO_STORE });

  const from = kstDate(new Date(Date.now() - (LOOKBACK_DAYS - 1) * 24 * 60 * 60 * 1000));
  const { data, error } = await db
    .from("release_notes")
    .select("notice_date, payload")
    .eq("has_features", true)
    .gte("notice_date", from)
    .order("notice_date", { ascending: false })
    .limit(LOOKBACK_DAYS);

  if (error) {
    console.warn("[notices] 조회 실패", error.message);
    return NextResponse.json(empty, { headers: NO_STORE });
  }
  const notes = (data ?? [])
    .map((row) => parseStoredNote(row.payload, String(row.notice_date).slice(0, 10)))
    .filter((n): n is ReleaseNote => n !== null);
  return NextResponse.json({ notes } satisfies ReleaseNotesResponse, { headers: NO_STORE });
}
