import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { checkRateLimit, clientIp } from "@/lib/net/rateLimit";
import { getGrowthDisclosures } from "@/lib/services/radarGrowth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/radar/growth/disclosures?force=false
 * DART 공시 레이더 [3년 고성장주] 칩: 고성장주의 최근 30일 눈여겨볼 공시 (레이더 카드와 같은 형식).
 * 3시간 저장(force=true 는 10분). 고성장주마다 Open DART list.json 1번 + 처음 보는 후보만 원문 판정(최대 20건),
 * 다 고른 뒤 AI 해설이 없는 것만 1번 묶어 보냄. 공용 속도 제한기·차단기 사용.
 */
export async function GET(req: NextRequest) {
  try {
    checkRateLimit(clientIp(req), {
      name: "radar-growth-disc",
      limit: 30,
      windowMs: 10 * 60_000,
      message: "고성장주 공시 요청이 너무 잦아요. 몇 분 뒤에 다시 눌러 주세요.",
    });
    const force = req.nextUrl.searchParams.get("force") === "true";
    const body = await getGrowthDisclosures(force);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
