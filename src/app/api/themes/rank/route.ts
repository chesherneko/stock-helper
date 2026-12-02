import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getThemeRank, parseDay } from "@/lib/services/themeRank";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/themes/rank?day=today|prev&force=false
 * [테마 순위] 15% 이상 오른 종목을 네이버 테마로 묶어 종목 수 순.
 * today: 상승률 순위 2~6회 요청 (2분 캐시) · prev: 저장된 지난 거래일 마감 순위 (외부 요청 0회)
 */
export async function GET(req: NextRequest) {
  try {
    const day = parseDay(req.nextUrl.searchParams.get("day"));
    const force = req.nextUrl.searchParams.get("force") === "true";
    const body = await getThemeRank(day, force);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
