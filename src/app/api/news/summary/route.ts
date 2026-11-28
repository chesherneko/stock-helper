import { NextResponse, type NextRequest } from "next/server";
import { summarizeNewsArticle } from "@/lib/news/articleSummary";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/news/summary?url=기사주소 — 읽기 모드 상단의 기사 1건 AI 요약.
 * 실패해도 200 + ok:false + 안내 문구.
 */
export async function GET(req: NextRequest) {
  const url = (req.nextUrl.searchParams.get("url") ?? "").trim();
  if (!url || url.length > 2048) {
    return NextResponse.json({ error: "기사 주소가 필요해요.", code: "SERVER_ERROR" }, { status: 400 });
  }
  const body = await summarizeNewsArticle(url);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
