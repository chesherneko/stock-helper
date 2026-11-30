import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { checkRateLimit, clientIp } from "@/lib/net/rateLimit";
import { getDartRadar } from "@/lib/services/radarDart";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/radar/dart?day=today|prev
 * [공시·테마 레이더] 코스피·코스닥 공시를 코드 규칙으로 걸러 돌려줍니다.
 *  - today: 마지막 확인 3분 안이고 대기 공시가 없으면 DB 결과만. 아니면 락을 잡고 새 공시만 증분 스캔
 *  - prev : 직전 평일 전수 스캔 결과 (아침 배치가 미리 채움, 비어 있을 때만 여기서 이어서 스캔)
 * 한 요청에서 받는 공시 원문은 최대 15건·20초. 남으면 pending_count 로 알리고, 화면이 알아서 이어 요청함.
 * (force 는 받아도 3분 쿨다운을 넘지 않습니다 — Open DART IP 차단 방지)
 */
export async function GET(req: NextRequest) {
  try {
    checkRateLimit(clientIp(req), {
      name: "radar-dart",
      limit: 90,
      windowMs: 10 * 60_000,
      message: "공시 레이더 요청이 너무 잦아요. 몇 분 뒤에 다시 눌러 주세요.",
    });
    const day = req.nextUrl.searchParams.get("day") === "prev" ? "prev" : "today";
    const body = await getDartRadar(day);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
