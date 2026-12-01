import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { checkRateLimit, clientIp } from "@/lib/net/rateLimit";
import { getKeywordNews } from "@/lib/services/radarNews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/radar/news?force=false
 * [공시·테마 레이더] 키워드 뉴스 (이재명·트럼프·젠슨황·애플·아마존·빅파마·단독·데이터센터·조단위 계약·기술이전·비만). 최근 48시간.
 * 15분 쿨다운(force=true 는 3분)으로 구글 뉴스 RSS 9회 수집 → 새 기사만 AI 1번 묶음 요약.
 */
export async function GET(req: NextRequest) {
  try {
    checkRateLimit(clientIp(req), {
      name: "radar-news",
      limit: 40,
      windowMs: 10 * 60_000,
      message: "뉴스 레이더 요청이 너무 잦아요. 몇 분 뒤에 다시 눌러 주세요.",
    });
    const force = req.nextUrl.searchParams.get("force") === "true";
    const body = await getKeywordNews(force);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
