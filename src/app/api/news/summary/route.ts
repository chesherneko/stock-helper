import { NextResponse, type NextRequest } from "next/server";
import { summarizeNewsArticle } from "@/lib/news/articleSummary";
import { errorResponse } from "@/lib/repo/http";
import { guardAiRequest } from "@/lib/net/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/news/summary?url=기사주소 — 읽기 모드 상단의 기사 1건 AI 요약.
 * 실패해도 200 + ok:false + 안내 문구.
 * PIN 헤더(x-user-pin-hash)가 필요하고, 같은 IP 는 10분에 30번까지만.
 */
export async function GET(req: NextRequest) {
  try {
    guardAiRequest(req, "news-summary");
  } catch (err) {
    return errorResponse(err);
  }
  const url = (req.nextUrl.searchParams.get("url") ?? "").trim();
  if (!url || url.length > 2048) {
    return NextResponse.json(
      { error: "기사 주소가 필요해요.", code: "SERVER_ERROR" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const body = await summarizeNewsArticle(url);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
