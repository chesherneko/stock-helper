import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { getScreener } from "@/lib/services/screener";

export const dynamic = "force-dynamic";

/**
 * GET /api/screener
 * [오늘의 후보] 평일 저녁 배치가 저장한 가장 최근 감별 결과 (외부 요청 0회).
 */
export async function GET() {
  try {
    const body = await getScreener();
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
