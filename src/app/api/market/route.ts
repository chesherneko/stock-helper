import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getMarketSnapshot, parseMarket } from "@/lib/services/marketSnapshot";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/market?market=ALL|KOSPI|KOSDAQ&force=false
 * 코스피·코스닥 시장 목록(최대 4회 요청)으로 거래대금·시총 상위 100종목 + 거래대금 순위.
 * heatmap_cache(테이블 이름은 예전 그대로) 2분 TTL. 외부 장애 시 마지막 정상 결과(stale=true) 또는 503 + 한국어 안내.
 */
export async function GET(req: NextRequest) {
  try {
    const market = parseMarket(req.nextUrl.searchParams.get("market"));
    const force = req.nextUrl.searchParams.get("force") === "true";
    const body = await getMarketSnapshot(market, force);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
