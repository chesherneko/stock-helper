import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getStockChart, parsePreset } from "@/lib/services/stockChart";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/stocks/[code]/chart?preset=ma|sr|bb|candle|none
 * 최근 6개월 일봉 + 선택 프리셋 오버레이 + 1줄 자동 해설 (모두 코드 계산). 일봉은 서버 메모리 5분 캐시.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const preset = parsePreset(req.nextUrl.searchParams.get("preset"));
    const force = req.nextUrl.searchParams.get("force") === "true";
    const body = await getStockChart(code, preset, force);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
