import "server-only";
import type { DataSource, Market, WatchlistItem } from "@/types";
import { getSupabaseServer } from "@/lib/supabase/server";
import { memDb } from "./memoryStore";
import { RepoError } from "./errors";
import { stockExists } from "./stocks";
import { STOCK_CODE_RE, normalizeStockCode } from "@/lib/stockCode";

export const WATCHLIST_MAX = 15;
export const PIN_HASH_RE = /^[a-f0-9]{64}$/;

interface JoinedRow {
  stock_code: string;
  sort_order: number | null;
  created_at: string;
  stock_master:
    | { stock_name: string; market: Market; custom_sector: string | null }
    | { stock_name: string; market: Market; custom_sector: string | null }[]
    | null;
}

export function assertPinHash(pinHash: string | null): string {
  const v = (pinHash ?? "").trim().toLowerCase();
  if (!PIN_HASH_RE.test(v)) {
    throw new RepoError(
      "INVALID_PIN_HASH",
      "PIN 정보가 없거나 형식이 올바르지 않습니다. PIN을 다시 입력해 주세요.",
      401,
    );
  }
  return v;
}

export function assertStockCode(code: unknown): string {
  const v = normalizeStockCode(code);
  if (!STOCK_CODE_RE.test(v)) {
    throw new RepoError("INVALID_STOCK_CODE", "종목코드는 6자리(숫자 또는 영문 대문자)여야 합니다.", 400);
  }
  return v;
}

export function currentSource(): DataSource {
  return getSupabaseServer() ? "supabase" : "memory";
}

export async function listWatchlist(pinHash: string): Promise<WatchlistItem[]> {
  const sb = getSupabaseServer();
  if (!sb) {
    const db = memDb();
    return db.watchlists
      .filter((w) => w.pin_hash === pinHash)
      .sort((a, b) => a.sort_order - b.sort_order)
      .flatMap((w) => {
        const s = db.stocks.get(w.stock_code);
        if (!s) return [];
        return [
          {
            stock_code: s.stock_code,
            stock_name: s.stock_name,
            market: s.market,
            custom_sector: s.custom_sector,
            sort_order: w.sort_order,
            created_at: w.created_at,
          },
        ];
      });
  }

  const { data, error } = await sb
    .from("watchlists")
    .select("stock_code, sort_order, created_at, stock_master(stock_name, market, custom_sector)")
    .eq("pin_hash", pinHash)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) throw new RepoError("SERVER_ERROR", `관심종목 조회 실패: ${error.message}`, 500);

  return ((data ?? []) as unknown as JoinedRow[]).flatMap((row) => {
    const m = Array.isArray(row.stock_master) ? row.stock_master[0] : row.stock_master;
    if (!m) return [];
    return [
      {
        stock_code: row.stock_code,
        stock_name: m.stock_name,
        market: m.market,
        custom_sector: m.custom_sector ?? "기타",
        sort_order: row.sort_order ?? 0,
        created_at: row.created_at,
      },
    ];
  });
}

export async function addToWatchlist(pinHash: string, code: string): Promise<void> {
  if (!(await stockExists(code))) {
    throw new RepoError("STOCK_NOT_FOUND", "등록되지 않은 종목코드입니다.", 404);
  }

  const current = await listWatchlist(pinHash);
  if (current.some((w) => w.stock_code === code)) {
    throw new RepoError("DUPLICATE", "이미 관심종목에 있는 종목입니다.", 409);
  }
  if (current.length >= WATCHLIST_MAX) {
    throw new RepoError(
      "LIMIT_EXCEEDED",
      `관심종목은 최대 ${WATCHLIST_MAX}개까지 담을 수 있습니다. 하나를 지운 뒤 다시 시도해 주세요.`,
      409,
    );
  }
  const nextOrder = current.reduce((max, w) => Math.max(max, w.sort_order), -1) + 1;

  const sb = getSupabaseServer();
  if (!sb) {
    memDb().watchlists.push({
      pin_hash: pinHash,
      stock_code: code,
      sort_order: nextOrder,
      created_at: new Date().toISOString(),
    });
    return;
  }

  const { error } = await sb
    .from("watchlists")
    .insert({ pin_hash: pinHash, stock_code: code, sort_order: nextOrder });
  if (error) {
    // 23505 = unique_violation (동시 요청으로 인한 중복)
    if (error.code === "23505") {
      throw new RepoError("DUPLICATE", "이미 관심종목에 있는 종목입니다.", 409);
    }
    throw new RepoError("SERVER_ERROR", `관심종목 추가 실패: ${error.message}`, 500);
  }
}

export async function removeFromWatchlist(pinHash: string, code: string): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    const db = memDb();
    db.watchlists = db.watchlists.filter(
      (w) => !(w.pin_hash === pinHash && w.stock_code === code),
    );
    return;
  }
  const { error } = await sb
    .from("watchlists")
    .delete()
    .eq("pin_hash", pinHash)
    .eq("stock_code", code);
  if (error) throw new RepoError("SERVER_ERROR", `관심종목 삭제 실패: ${error.message}`, 500);
}
