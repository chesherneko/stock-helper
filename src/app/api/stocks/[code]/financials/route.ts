import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { withTiming } from "@/lib/net/timing";
import { getStockFinancials } from "@/lib/services/stockFinancials";
import { guardAiRequest } from "@/lib/net/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/stocks/[code]/financials?force=false
 * Open DART 재무제표(CFS→OFS 폴백) + 코드 기반 신호등 + Gemini 2줄 해설 (14일 캐시).
 * 키 누락·일시 오류 시 200 + summary:null + notices(한국어 안내).
 * force=true(캐시 무시 → Gemini 재호출)는 PIN 헤더가 필요하고, 같은 IP 는 10분에 30번까지만.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const force = req.nextUrl.searchParams.get("force") === "true";
    if (force) guardAiRequest(req, "financials-force");
    const { value: body, header } = await withTiming(`financials ${code}`, () => getStockFinancials(code, force));
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store", "Server-Timing": header } });
  } catch (err) {
    return errorResponse(err);
  }
}
