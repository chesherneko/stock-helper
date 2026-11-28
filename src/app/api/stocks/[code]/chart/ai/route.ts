import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getChartAi } from "@/lib/services/stockChart";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/stocks/[code]/chart/ai — 차트 AI 쉬운 해설 3줄.
 * 숫자·판정은 모두 코드가 계산한 사실 문장에서만 가져오고, Gemini 는 쉬운 말로 풀어 쓰기만 합니다.
 * 해설에 사실에 없는 숫자가 나오면 버리고 다시 요청합니다. 실패해도 200 + ok:false + 안내.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const body = await getChartAi(code);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
