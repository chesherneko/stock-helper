import "server-only";
import type { ThemeTag } from "@/types";
import { mapLimit } from "@/lib/async/mapLimit";
import { normalizeStockCode, STOCK_CODE_RE } from "@/lib/stockCode";
import { MarketDataError, getText, parseMobileStockQuotes, type MobileStockQuote } from "./marketData";

/** [오늘의 후보] 테마 종목 목록에 함께 오는 종목 시세 */
export type ThemeStockQuote = MobileStockQuote;

/**
 * [테마 순위] 네이버 증권 테마 분류 (m.stock.naver.com JSON).
 *  - 테마 목록: /api/stocks/theme?page=N&pageSize=100 (약 265개 → 3회)
 *  - 테마별 종목: /api/stocks/theme/{no}?page=1&pageSize=100 (테마당 1회, 100개 넘으면 다음 페이지)
 * 옛 finance.naver.com 테마 페이지는 stock.naver.com 으로 넘어가 쓰지 않습니다.
 * 전체가 약 270회 요청이라 아침 작업과 저녁 감별 작업에서만 받습니다.
 * [오늘의 후보] 테마 종목 응답에는 종목마다 시세·거래대금·시가총액·거래정지 여부가 함께 와서, 감별기의 전 종목 시세로 그대로 씁니다.
 */

const BASE = "https://m.stock.naver.com/api/stocks/theme";
const REFERER = "https://m.stock.naver.com/";
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const CONCURRENCY = 3;
const PAUSE_MS = 150;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<unknown> {
  const text = await getText("네이버 금융", url, { referer: REFERER });
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new MarketDataError("네이버 금융 테마 응답을 읽지 못했어요.", { cause: err });
  }
}

const totalOf = (json: unknown) => Number((json as { totalCount?: unknown } | null)?.totalCount) || 0;

/** 테마 목록 JSON → 테마 번호·이름 */
export function parseThemeList(json: unknown): ThemeTag[] {
  const groups = (json as { groups?: { no?: unknown; name?: unknown }[] } | null)?.groups;
  if (!Array.isArray(groups)) throw new MarketDataError("네이버 금융 테마 목록 형식이 바뀌었어요.");
  const out: ThemeTag[] = [];
  for (const g of groups) {
    const theme_no = String(g?.no ?? "").trim();
    const theme_name = String(g?.name ?? "").replace(/\s+/g, " ").trim();
    if (/^\d+$/.test(theme_no) && theme_name) out.push({ theme_no, theme_name });
  }
  return out;
}

/** 테마 종목 JSON → 개별 주식 종목코드 (ETF·ETN 등은 뺌) */
export function parseThemeMembers(json: unknown): string[] {
  const stocks = (json as { stocks?: { itemCode?: unknown; stockEndType?: unknown }[] } | null)?.stocks;
  if (!Array.isArray(stocks)) throw new MarketDataError("네이버 금융 테마 종목 형식이 바뀌었어요.");
  const out: string[] = [];
  for (const s of stocks) {
    if (s?.stockEndType && s.stockEndType !== "stock") continue;
    const code = normalizeStockCode(String(s?.itemCode ?? ""));
    if (STOCK_CODE_RE.test(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** 전체 테마 목록 (totalCount 만큼 페이지를 넘김) */
export async function fetchThemeList(): Promise<ThemeTag[]> {
  const all = new Map<string, ThemeTag>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const json = await getJson(`${BASE}?page=${page}&pageSize=${PAGE_SIZE}`);
    for (const t of parseThemeList(json)) if (!all.has(t.theme_no)) all.set(t.theme_no, t);
    if (page * PAGE_SIZE >= totalOf(json)) break;
    await sleep(PAUSE_MS);
  }
  if (all.size === 0) throw new MarketDataError("네이버 금융 테마 목록이 비어 있어요.");
  return [...all.values()];
}

async function fetchThemeMembers(no: string): Promise<ThemeStockQuote[]> {
  const byCode = new Map<string, ThemeStockQuote>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const json = await getJson(`${BASE}/${encodeURIComponent(no)}?page=${page}&pageSize=${PAGE_SIZE}`);
    for (const q of parseMobileStockQuotes(json)) if (!byCode.has(q.stock_code)) byCode.set(q.stock_code, q);
    await sleep(PAUSE_MS);
    if (page * PAGE_SIZE >= totalOf(json)) break;
  }
  return [...byCode.values()];
}

export interface ThemeMembership extends ThemeTag {
  stock_code: string;
}

/**
 * 전체 테마 → 종목 소속표 + 소속 종목 시세(같은 응답에 들어 있어 추가 요청 없음).
 * 일부 테마가 실패해도 나머지로 진행하고 실패 수를 알려 줍니다.
 * 절반 넘게 실패하면 (차단·형식 변경) MarketDataError — 어제 소속표를 지우지 않도록.
 */
export async function fetchThemeMemberships(): Promise<{
  rows: ThemeMembership[];
  themes: number;
  failed: number;
  /** 종목코드 → 시세 (여러 테마에 나와도 하나) */
  quotes: Map<string, ThemeStockQuote>;
  /** 테마별 소속 종목 시세 (성공한 테마만) */
  members: { theme: ThemeTag; quotes: ThemeStockQuote[] }[];
}> {
  const themes = await fetchThemeList();
  let failed = 0;
  const lists = await mapLimit(themes, CONCURRENCY, async (t) => {
    try {
      return { theme: t, quotes: await fetchThemeMembers(t.theme_no) };
    } catch {
      failed++;
      return null;
    }
  });
  if (failed > themes.length / 2) {
    throw new MarketDataError(`테마 ${themes.length}개 중 ${failed}개를 받지 못했어요.`);
  }
  const members = lists.filter((l): l is { theme: ThemeTag; quotes: ThemeStockQuote[] } => !!l);
  const quotes = new Map<string, ThemeStockQuote>();
  for (const m of members) for (const q of m.quotes) if (!quotes.has(q.stock_code)) quotes.set(q.stock_code, q);
  const rows = members.flatMap((m) => m.quotes.map((q) => ({ ...m.theme, stock_code: q.stock_code })));
  return { rows, themes: themes.length, failed, quotes, members };
}
