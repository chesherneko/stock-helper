import { NextResponse, type NextRequest } from "next/server";
import { readArticle } from "@/lib/news/reader";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * GET /api/news/read?url=기사주소 — 읽기 모드 본문 추출.
 * 본문은 저장·캐시하지 않습니다 (no-store). 실패해도 200 + ok:false + 안내 문구.
 */
export async function GET(req: NextRequest) {
  const url = (req.nextUrl.searchParams.get("url") ?? "").trim();
  if (!url || url.length > 2048) {
    return NextResponse.json({ error: "기사 주소가 필요해요.", code: "SERVER_ERROR" }, { status: 400 });
  }
  const body = await readArticle(url);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
