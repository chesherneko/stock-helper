import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { withTiming } from "@/lib/net/timing";
import { getStockChart, parsePreset } from "@/lib/services/stockChart";
import { parseRange } from "@/lib/analysis/chartTimeframe";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/stocks/[code]/chart?preset=ma|sr|bb|candle|none&range=3m|6m|1y|weekly
 * 고른 기간의 일봉(또는 주봉) + 선택 프리셋 오버레이 + 1줄 자동 해설 (모두 코드 계산).
 * 일봉은 서버 메모리 5분 캐시 — 기간·주봉을 바꿔도 외부 시세를 다시 받지 않음.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const preset = parsePreset(req.nextUrl.searchParams.get("preset"));
    const range = parseRange(req.nextUrl.searchParams.get("range"));
    const force = req.nextUrl.searchParams.get("force") === "true";
    const { value: body, header } = await withTiming(`chart ${code}`, () => getStockChart(code, preset, force, range));
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store", "Server-Timing": header } });
  } catch (err) {
    return errorResponse(err);
  }
}
