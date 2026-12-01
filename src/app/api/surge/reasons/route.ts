import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { guardAiRequest } from "@/lib/net/rateLimit";
import { getSurgeReasons, parseCodes } from "@/lib/services/surge";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/surge/reasons?codes=...
 * [급등 장대양봉] 찾은 종목 전부의 최근 기사·공시 제목을 모아 Gemini 에 한 번에 "왜 올랐나"를 묻고 종목별 이유를 돌려줌 (화면은 각 종목 줄 아래에 붙임).
 * 숫자는 코드가 계산한 사실·제목에 있는 것만 남깁니다. AI 가 실패하면 200 + ok:false + 기사·공시 제목 정리.
 * PIN 헤더(x-user-pin-hash)가 필요하고, 같은 IP 는 10분에 30번까지만.
 */
export async function GET(req: NextRequest) {
  try {
    guardAiRequest(req, "surge-reasons");
    const body = await getSurgeReasons(parseCodes(req.nextUrl.searchParams.get("codes")));
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
