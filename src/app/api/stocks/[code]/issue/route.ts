import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { withTiming } from "@/lib/net/timing";
import { getStockIssue } from "@/lib/services/stockIssue";
import { guardAiRequest } from "@/lib/net/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/stocks/[code]/issue?force=false
 * 구글 뉴스 RSS + DART 최근 7일 공시 + Gemini 요약 (10분 캐시).
 * 외부 키가 없거나 일시 오류가 나도 200 + 부분 결과 + notices(한국어 안내)를 돌려줍니다.
 * stage=quick 이면 캐시가 없을 때 AI 요약 전 목록만 먼저 돌려줌(ai_pending: true).
 * force=true(캐시 무시 → Gemini 재호출)는 PIN 헤더가 필요하고, 같은 IP 는 10분에 30번까지만.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const force = req.nextUrl.searchParams.get("force") === "true";
    // stage=quick: 기사·공시 목록 먼저 (AI 요약 전). force 와 함께 쓰면 무시하고 전체를 만듦
    const quick = !force && req.nextUrl.searchParams.get("stage") === "quick";
    if (force) guardAiRequest(req, "issue-force");
    const { value: body, header } = await withTiming(`issue ${code}`, () => getStockIssue(code, force, quick ? "quick" : "full"));
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store", "Server-Timing": header } });
  } catch (err) {
    return errorResponse(err);
  }
}
