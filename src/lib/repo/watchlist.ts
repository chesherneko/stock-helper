import "server-only";
import type { DataSource, Market, WatchlistItem, WatchlistPatchBody } from "@/types";
import { WATCHLIST_MEMO_MAX } from "@/types";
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
  target_price?: number | null;
  stop_price?: number | null;
  memo?: string | null;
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
            target_price: w.target_price ?? null,
            stop_price: w.stop_price ?? null,
            memo: w.memo ?? null,
          },
        ];
      });
  }

  const query = (cols: string) =>
    sb
      .from("watchlists")
      .select(`${cols}, stock_master(stock_name, market, custom_sector)`)
      .eq("pin_hash", pinHash)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

  let { data, error } = await query("stock_code, sort_order, created_at, target_price, stop_price, memo");
  // 004_watchlist_notes.sql 적용 전이면 기준선 칸 없이 목록만이라도 보여줌
  if (error && isMissingColumn(error)) {
    ({ data, error } = await query("stock_code, sort_order, created_at"));
  }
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
        target_price: row.target_price ?? null,
        stop_price: row.stop_price ?? null,
        memo: row.memo ?? null,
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

// ─────────────────────────────────────────────────────────────
// [Phase 6] 나만의 기준선(목표가·손절가·메모) & 순서 이동
// ─────────────────────────────────────────────────────────────

/** 컬럼이 아직 없을 때(마이그레이션 전) Postgres/PostgREST 가 주는 오류 */
function isMissingColumn(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /column .* does not exist|Could not find the '.*' column/i.test(error.message ?? "")
  );
}

const PRICE_MAX = 100_000_000;
const MIGRATION_NOTICE =
  "기준선을 저장할 칸이 아직 없어요. Supabase에 004_watchlist_notes.sql 을 먼저 적용해 주세요.";

function parsePrice(v: unknown, label: string): number | null {
  if (v === null || v === "") return null;
  const n = typeof v === "string" ? Number(v.replace(/[,\s원]/g, "")) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n <= 0 || n > PRICE_MAX) {
    throw new RepoError("INVALID_INPUT", `${label}는 1원 이상의 정수(원)로 입력해 주세요.`, 400);
  }
  return n;
}

function parseMemo(v: unknown): string | null {
  if (v === null) return null;
  if (typeof v !== "string") throw new RepoError("INVALID_INPUT", "메모는 글자로 입력해 주세요.", 400);
  // 줄바꿈·제어 문자는 공백으로 (한 줄 메모)
  const t = v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!t) return null;
  if ([...t].length > WATCHLIST_MEMO_MAX) {
    throw new RepoError("INVALID_INPUT", `메모는 ${WATCHLIST_MEMO_MAX}자까지 쓸 수 있어요.`, 400);
  }
  return t;
}

export type WatchlistPatch =
  | {
      kind: "item";
      code: string;
      notes: Partial<Pick<WatchlistItem, "target_price" | "stop_price" | "memo">>;
      direction: "up" | "down" | null;
    }
  | { kind: "order"; order: string[] };

/**
 * PATCH 본문 검사.
 * - { order: [...] }            : 끌어다 놓기로 정한 전체 순서
 * - { stock_code, direction }   : 바로 위/아래와 맞바꾸기
 * - { stock_code, target_price?, stop_price?, memo? } : 보낸 항목만 수정
 */
export function parseWatchlistPatch(raw: unknown): WatchlistPatch {
  const body = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof WatchlistPatchBody | "code", unknown>
  >;
  if (body.order !== undefined) {
    if (!Array.isArray(body.order) || body.order.length > WATCHLIST_MAX) {
      throw new RepoError("INVALID_INPUT", "순서 목록 형식이 올바르지 않아요.", 400);
    }
    const order = body.order.map(assertStockCode);
    if (new Set(order).size !== order.length) {
      throw new RepoError("INVALID_INPUT", "순서 목록에 같은 종목이 두 번 있어요.", 400);
    }
    return { kind: "order", order };
  }
  const code = assertStockCode(body.stock_code ?? body.code);
  const notes: Extract<WatchlistPatch, { kind: "item" }>["notes"] = {};
  if ("target_price" in body) notes.target_price = parsePrice(body.target_price, "목표가");
  if ("stop_price" in body) notes.stop_price = parsePrice(body.stop_price, "손절가");
  if ("memo" in body) notes.memo = parseMemo(body.memo);
  const d = body.direction;
  if (d !== undefined && d !== null && d !== "up" && d !== "down") {
    throw new RepoError("INVALID_INPUT", "순서 이동은 up 또는 down 만 쓸 수 있어요.", 400);
  }
  const direction = d === "up" || d === "down" ? d : null;
  if (!direction && !Object.keys(notes).length) {
    throw new RepoError("INVALID_INPUT", "바꿀 내용이 없어요.", 400);
  }
  return { kind: "item", code, notes, direction };
}

export async function patchWatchlist(pinHash: string, patch: WatchlistPatch): Promise<void> {
  const current = await listWatchlist(pinHash);
  const codes = current.map((w) => w.stock_code);

  if (patch.kind === "order") {
    // 그 사이 다른 기기에서 넣고 뺐으면 맞지 않음 → 새로고침 안내
    const same = patch.order.length === codes.length && patch.order.every((c) => codes.includes(c));
    if (!same) {
      throw new RepoError("INVALID_INPUT", "관심종목 목록이 바뀌었어요. 새로고침한 뒤 다시 옮겨 주세요.", 409);
    }
    await applyOrder(pinHash, current, patch.order);
    return;
  }

  const idx = codes.indexOf(patch.code);
  if (idx < 0) {
    throw new RepoError("STOCK_NOT_FOUND", "관심종목에 없는 종목이에요. 목록을 새로고침해 주세요.", 404);
  }
  if (Object.keys(patch.notes).length) await updateNotes(pinHash, patch.code, patch.notes);
  if (patch.direction) {
    const target = patch.direction === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= codes.length) return; // 이미 맨 위/맨 아래
    const order = [...codes];
    [order[idx], order[target]] = [order[target], order[idx]];
    await applyOrder(pinHash, current, order);
  }
}

async function updateNotes(
  pinHash: string,
  code: string,
  notes: Extract<WatchlistPatch, { kind: "item" }>["notes"],
): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    const row = memDb().watchlists.find((w) => w.pin_hash === pinHash && w.stock_code === code);
    if (row) Object.assign(row, notes);
    return;
  }
  const { error } = await sb.from("watchlists").update(notes).eq("pin_hash", pinHash).eq("stock_code", code);
  if (error) {
    if (isMissingColumn(error)) throw new RepoError("SERVER_ERROR", MIGRATION_NOTICE, 500);
    // 23514 = check_violation (0 이하 가격)
    if (error.code === "23514") throw new RepoError("INVALID_INPUT", "가격은 1원 이상이어야 해요.", 400);
    throw new RepoError("SERVER_ERROR", `기준선 저장 실패: ${error.message}`, 500);
  }
}

/** 새 순서대로 sort_order 를 0,1,2… 로 다시 매김 (바뀐 행만 저장, 예전 행의 중복 0 도 함께 정리) */
async function applyOrder(pinHash: string, current: WatchlistItem[], order: string[]): Promise<void> {
  const before = new Map(current.map((w) => [w.stock_code, w.sort_order]));
  const changed = order.map((code, i) => ({ code, i })).filter(({ code, i }) => before.get(code) !== i);
  if (!changed.length) return;

  const sb = getSupabaseServer();
  if (!sb) {
    const rows = memDb().watchlists;
    for (const { code, i } of changed) {
      const row = rows.find((w) => w.pin_hash === pinHash && w.stock_code === code);
      if (row) row.sort_order = i;
    }
    return;
  }
  const results = await Promise.all(
    changed.map(({ code, i }) =>
      sb.from("watchlists").update({ sort_order: i }).eq("pin_hash", pinHash).eq("stock_code", code),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new RepoError("SERVER_ERROR", `순서 변경 실패: ${failed.error.message}`, 500);
}
