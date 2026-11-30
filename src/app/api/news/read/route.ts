import { NextResponse, type NextRequest } from "next/server";
import type { NewsReadResponse } from "@/types";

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
  try {
    // 본문 추출기(jsdom)는 필요할 때만 불러옴: 불러오기에 실패해도 500 대신 안내 문구로 답함
    const { readArticle } = await import("@/lib/news/reader");
    const body = await readArticle(url);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[news/read] 본문 추출 실패", err);
    const body: NewsReadResponse = { ok: false, url, press: null, message: "본문을 가져오는 중 문제가 생겼어요. 원문에서 봐 주세요." };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  }
}
