import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { checkRateLimit, clientIp } from "@/lib/net/rateLimit";
import { getGrowthDisclosures } from "@/lib/services/radarGrowth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/radar/growth/disclosures?force=false
 * [3년 고성장주 → 최근 공시] 고성장주의 최근 30일 공시를 최신순으로.
 * 3시간 저장(force=true 는 10분), 고성장주마다 Open DART list.json 1번 (공용 속도 제한기·차단기 사용).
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
