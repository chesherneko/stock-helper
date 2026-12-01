import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getSurgeList, parseCodes } from "@/lib/services/surge";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/surge?codes=005930,000660
 * [급등 장대양봉] 전 거래일 10% 이상 상승 + 장대양봉 종목. codes 는 관심종목 (늘 함께 확인).
 * 외부 요청: 그날 처음 한 번만 상승률 순위 2회 + 후보 종목 일봉 1회씩. 이후에는 저장된 결과를 그대로 씀.
 */
export async function GET(req: NextRequest) {
  try {
    const body = await getSurgeList(parseCodes(req.nextUrl.searchParams.get("codes")));
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
