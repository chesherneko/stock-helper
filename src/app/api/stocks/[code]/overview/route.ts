import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { withTiming } from "@/lib/net/timing";
import { getStockOverview } from "@/lib/services/stockOverview";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/stocks/[code]/overview?force=false — [종목 정보] 시세·52주·수급·동종업계·애널리스트·배당 보조값.
 * 서버 메모리 3분 캐시(최대 100종목), force=true 는 30초에 1번만 새로 받음.
 * 일부 블록이 실패해도 200 + 해당 블록 null + notices(한국어 안내).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const force = req.nextUrl.searchParams.get("force") === "true";
    const { value: body, header } = await withTiming(`overview ${code}`, () => getStockOverview(code, force));
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store", "Server-Timing": header } });
  } catch (err) {
    return errorResponse(err);
  }
}
