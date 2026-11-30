import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getHighGrowth } from "@/lib/services/radarGrowth";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * GET /api/radar/growth
 * [공시·테마 레이더] 3년 연속 영업이익 +25% 고성장주 (high_growth_stocks 조회, 외부 API 호출 0회).
 */
export async function GET() {
  try {
    const body = await getHighGrowth();
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
