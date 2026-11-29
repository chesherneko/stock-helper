import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getQuotes, parseCodes } from "@/lib/services/watchlistQuotes";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/stocks/quotes?codes=005930,000660 — 관심종목·상세 헤더용 현재가 (최대 15개).
 * 히트맵 스냅샷 → 없는 종목만 네이버 개별 시세. 받지 못한 종목은 null + notices.
 */
export async function GET(req: NextRequest) {
  try {
    const codes = parseCodes(req.nextUrl.searchParams.get("codes"));
    const body = await getQuotes(codes);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
