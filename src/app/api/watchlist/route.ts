import { NextResponse, type NextRequest } from "next/server";
import type { WatchlistResponse } from "@/types";
import {
  WATCHLIST_MAX,
  addToWatchlist,
  assertPinHash,
  assertStockCode,
  currentSource,
  listWatchlist,
  parseWatchlistPatch,
  patchWatchlist,
  removeFromWatchlist,
} from "@/lib/repo/watchlist";
import { errorResponse } from "@/lib/repo/http";

export const dynamic = "force-dynamic";

const PIN_HEADER = "x-user-pin-hash";

async function respondWithList(pinHash: string, status = 200) {
  const body: WatchlistResponse = {
    items: await listWatchlist(pinHash),
    max: WATCHLIST_MAX,
    source: currentSource(),
  };
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readCode(req: NextRequest): Promise<unknown> {
  const fromQuery = req.nextUrl.searchParams.get("code");
  if (fromQuery) return fromQuery;
  try {
    const body = (await req.json()) as { stock_code?: unknown; code?: unknown };
    return body.stock_code ?? body.code;
  } catch {
    return undefined;
  }
}

/** GET /api/watchlist — 내 관심종목 목록 */
export async function GET(req: NextRequest) {
  try {
    const pinHash = assertPinHash(req.headers.get(PIN_HEADER));
    return await respondWithList(pinHash);
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/watchlist  body: { stock_code } — 추가 (중복 방지, 최대 15개) */
export async function POST(req: NextRequest) {
  try {
    const pinHash = assertPinHash(req.headers.get(PIN_HEADER));
    const code = assertStockCode(await readCode(req));
    await addToWatchlist(pinHash, code);
    return await respondWithList(pinHash, 201);
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * [Phase 6] PATCH /api/watchlist
 * body: { stock_code, target_price?, stop_price?, memo? } — 보낸 항목만 수정 (null = 지우기)
 *       { stock_code, direction: "up" | "down" }           — 바로 위/아래 종목과 순서 맞바꿈
 */
export async function PATCH(req: NextRequest) {
  try {
    const pinHash = assertPinHash(req.headers.get(PIN_HEADER));
    const raw: unknown = await req.json().catch(() => null);
    await patchWatchlist(pinHash, parseWatchlistPatch(raw));
    return await respondWithList(pinHash);
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/watchlist?code=005930 (또는 body: { stock_code }) — 삭제 */
export async function DELETE(req: NextRequest) {
  try {
    const pinHash = assertPinHash(req.headers.get(PIN_HEADER));
    const code = assertStockCode(await readCode(req));
    await removeFromWatchlist(pinHash, code);
    return await respondWithList(pinHash);
  } catch (err) {
    return errorResponse(err);
  }
}
