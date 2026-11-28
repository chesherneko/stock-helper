import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getStockFinancials } from "@/lib/services/stockFinancials";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/stocks/[code]/financials?force=false
 * Open DART 재무제표(CFS→OFS 폴백) + 코드 기반 신호등 + Gemini 2줄 해설 (14일 캐시).
 * 키 누락·일시 오류 시 200 + summary:null + notices(한국어 안내).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const force = req.nextUrl.searchParams.get("force") === "true";
    const body = await getStockFinancials(code, force);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
