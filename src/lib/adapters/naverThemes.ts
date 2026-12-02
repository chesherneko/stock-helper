import "server-only";
import type { ThemeTag } from "@/types";
import { mapLimit } from "@/lib/async/mapLimit";
import { normalizeStockCode, STOCK_CODE_RE } from "@/lib/stockCode";
import { decodeEntities } from "@/lib/text/html";
import { MarketDataError, getText } from "./marketData";

/**
 * [테마 순위] 네이버 금융 테마 분류 (finance.naver.com, EUC-KR HTML).
 *  - 테마 목록: /sise/theme.naver?page=N (한 페이지 약 40개, 약 7페이지)
 *  - 테마별 종목: /sise/sise_group_detail.naver?type=theme&no=N
 * 테마 하나에 요청 1회라 전체가 약 270회 → 하루 한 번 아침 작업에서만 받습니다.
 */

const BASE = "https://finance.naver.com";
const REFERER = `${BASE}/sise/theme.naver`;
const MAX_LIST_PAGES = 15;
const CONCURRENCY = 3;
const PAUSE_MS = 150;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 테마 목록 페이지 HTML → 테마 번호·이름 */
export function parseThemeListHtml(html: string): ThemeTag[] {
  const out: ThemeTag[] = [];
  const seen = new Set<string>();
  const re = /sise_group_detail\.naver\?type=theme&(?:amp;)?no=(\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(re)) {
    const theme_no = m[1];
    const theme_name = decodeEntities(m[2].replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
    if (!theme_name || seen.has(theme_no)) continue;
    seen.add(theme_no);
    out.push({ theme_no, theme_name });
  }
  return out;
}

/** 테마 상세 페이지 HTML → 소속 종목코드 (종목 표 안의 종목 링크만) */
export function parseThemeMembersHtml(html: string): string[] {
  // 종목 표(type_5)가 있으면 그 안만 봅니다 (오른쪽 광고·인기 종목 링크 제외)
  const table = html.match(/<table[^>]*class="type_5"[^>]*>([\s\S]*?)<\/table>/i)?.[1] ?? html;
  const codes = new Set<string>();
  for (const m of table.matchAll(/\/item\/main\.naver\?code=([0-9A-Za-z]{6})(?![0-9A-Za-z])/g)) {
    const code = normalizeStockCode(m[1]);
    if (STOCK_CODE_RE.test(code)) codes.add(code);
  }
  return [...codes];
}

async function fetchHtml(url: string): Promise<string> {
  return getText("네이버 금융", url, { encoding: "euc-kr", referer: REFERER });
}

/** 전체 테마 목록. 새 테마가 안 나오는 페이지에서 멈춤 */
export async function fetchThemeList(): Promise<ThemeTag[]> {
  const all = new Map<string, ThemeTag>();
  for (let page = 1; page <= MAX_LIST_PAGES; page++) {
    const list = parseThemeListHtml(await fetchHtml(`${BASE}/sise/theme.naver?page=${page}`));
    const before = all.size;
    for (const t of list) if (!all.has(t.theme_no)) all.set(t.theme_no, t);
    if (all.size === before) break;
    await sleep(PAUSE_MS);
  }
  if (all.size === 0) throw new MarketDataError("네이버 금융 테마 목록 형식이 바뀌었어요.");
  return [...all.values()];
}

export interface ThemeMembership extends ThemeTag {
  stock_code: string;
}

/**
 * 전체 테마 → 종목 소속표. 일부 테마가 실패해도 나머지로 진행하고 실패 수를 알려 줍니다.
 * 절반 넘게 실패하면 (차단·형식 변경) MarketDataError — 어제 소속표를 지우지 않도록.
 */
export async function fetchThemeMemberships(): Promise<{ rows: ThemeMembership[]; themes: number; failed: number }> {
  const themes = await fetchThemeList();
  let failed = 0;
  const lists = await mapLimit(themes, CONCURRENCY, async (t) => {
    try {
      const codes = parseThemeMembersHtml(
        await fetchHtml(`${BASE}/sise/sise_group_detail.naver?type=theme&no=${encodeURIComponent(t.theme_no)}`),
      );
      await sleep(PAUSE_MS);
      return codes.map((stock_code) => ({ ...t, stock_code }));
    } catch {
      failed++;
      return [];
    }
  });
  if (failed > themes.length / 2) {
    throw new MarketDataError(`테마 ${themes.length}개 중 ${failed}개를 받지 못했어요.`);
  }
  return { rows: lists.flat(), themes: themes.length, failed };
}
