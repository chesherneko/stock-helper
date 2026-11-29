import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getStockIssue } from "@/lib/services/stockIssue";
import { guardAiRequest } from "@/lib/net/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/stocks/[code]/issue?force=false
 * 구글 뉴스 RSS + DART 최근 7일 공시 + Gemini 요약 (10분 캐시).
 * 외부 키가 없거나 일시 오류가 나도 200 + 부분 결과 + notices(한국어 안내)를 돌려줍니다.
 * force=true(캐시 무시 → Gemini 재호출)는 PIN 헤더가 필요하고, 같은 IP 는 10분에 30번까지만.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const force = req.nextUrl.searchParams.get("force") === "true";
    if (force) guardAiRequest(req, "issue-force");
    const body = await getStockIssue(code, force);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
