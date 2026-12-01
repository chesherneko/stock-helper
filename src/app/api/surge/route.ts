import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getSurgeList, parseCodes } from "@/lib/services/surge";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/surge?codes=005930,000660&force=false
 * [급등 장대양봉] 전 거래일 10% 이상 상승 + 장대양봉 종목. codes 는 관심종목 (늘 함께 확인).
 * 외부 요청: 상승률 순위 2회 + 후보 종목 일봉 1회씩 (서버 메모리에 보관해 다시 받지 않음).
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const body = await getSurgeList(parseCodes(sp.get("codes")), sp.get("force") === "true");
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
