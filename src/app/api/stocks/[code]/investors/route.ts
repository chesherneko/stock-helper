import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getInvestorFlow } from "@/lib/services/stockInvestors";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/stocks/[code]/investors — [Phase 7] 최근 5거래일 외국인·기관 순매수와 연속 일수 요약.
 * 외부 소스 실패 시 200 + days: [] + notices (화면은 칩을 숨김). 서버 메모리 5분 캐시.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const body = await getInvestorFlow(code);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
