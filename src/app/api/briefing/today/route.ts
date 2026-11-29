import { NextResponse } from "next/server";
import type { BriefingTodayResponse } from "@/types";
import { getSupabaseServer } from "@/lib/supabase/server";
import { kstDate } from "@/lib/briefing/kst";
import { parseStoredBriefing } from "@/lib/briefing/compose";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * [Phase 4] GET /api/briefing/today
 * morning_briefings 에서 briefing_date 가 가장 최근인 1건을 돌려줍니다.
 * 주말·공휴일이나 08:15 전에 열어도 직전 브리핑이 보이도록 "오늘 날짜"로 거르지 않고, is_today 로만 알려 줍니다.
 * 테이블이 비었거나 Supabase 설정이 없으면 500 대신 빈 상태 안내를 돌려줍니다.
 */
export async function GET() {
  const today = kstDate();
  const empty = (notice: string): BriefingTodayResponse => ({
    briefing: null,
    briefing_date: null,
    is_today: false,
    today,
    notice,
  });

  const db = getSupabaseServer();
  if (!db) {
    return NextResponse.json(empty("Supabase 설정이 없어 아침 브리핑을 불러올 수 없어요."), { headers: NO_STORE });
  }

  const { data, error } = await db
    .from("morning_briefings")
    .select("briefing_date, payload")
    .order("briefing_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("[briefing] 조회 실패", error.message);
    return NextResponse.json(
      { error: "아침 브리핑을 잠시 불러오지 못했어요. 잠시 후 새로고침해 주세요.", code: "SERVER_ERROR" },
      { status: 503, headers: NO_STORE },
    );
  }
  if (!data) {
    return NextResponse.json(
      empty("아직 저장된 아침 브리핑이 없어요. 평일 아침 8시 15분쯤 자동으로 만들어져요."),
      { headers: NO_STORE },
    );
  }

  const date = String(data.briefing_date).slice(0, 10);
  const briefing = parseStoredBriefing(data.payload, date);
  if (!briefing) {
    return NextResponse.json(empty("저장된 브리핑 형식이 맞지 않아 보여드리지 못했어요."), { headers: NO_STORE });
  }
  const body: BriefingTodayResponse = { briefing, briefing_date: date, is_today: date === today, today };
  return NextResponse.json(body, { headers: NO_STORE });
}
