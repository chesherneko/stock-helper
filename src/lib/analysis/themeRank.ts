import type { Market, ThemeRankGroup, ThemeRankStock, ThemeTag } from "@/types";
import { round2 } from "@/lib/math";
import { kstClock, kstDate, kstYmd, prevWeekday } from "@/lib/time/kst";

/** [테마 순위] 이만큼(%) 이상 오른 종목만 셉니다 */
export const THEME_MIN_CHANGE_PCT = 15;
/** 기준 이상 종목이 이 수보다 적은 테마는 순위에서 뺍니다 */
export const THEME_MIN_STOCKS = 2;

export interface RisingStock {
  stock_code: string;
  stock_name: string;
  market: Market;
  price: number;
  change_pct: number;
  custom_sector?: string;
}

export interface ThemeRankResult {
  rising_count: number;
  tagged_count: number;
  themes: ThemeRankGroup[];
}

/**
 * 오른 종목들 → 테마별 순위.
 * 1) 등락률 THEME_MIN_CHANGE_PCT 이상만 2) 테마가 있는 종목만, 여러 테마면 모든 테마에 한 번씩
 * 3) 종목 수 많은 순 → 같으면 평균 등락률 높은 순 → 테마 이름 순. 테마 안 종목은 등락률 높은 순.
 */
export function rankThemes(
  rising: RisingStock[],
  themesOf: Map<string, ThemeTag[]>,
  { minChangePct = THEME_MIN_CHANGE_PCT, minStocks = THEME_MIN_STOCKS } = {},
): ThemeRankResult {
  const seen = new Set<string>();
  const hits = rising.filter((s) => {
    if (!(s.change_pct >= minChangePct) || seen.has(s.stock_code)) return false;
    seen.add(s.stock_code);
    return true;
  });

  const groups = new Map<string, { tag: ThemeTag; stocks: ThemeRankStock[] }>();
  let tagged = 0;
  for (const s of hits) {
    const tags = themesOf.get(s.stock_code) ?? [];
    if (tags.length === 0) continue;
    tagged++;
    const stock: ThemeRankStock = {
      stock_code: s.stock_code,
      stock_name: s.stock_name,
      market: s.market,
      custom_sector: s.custom_sector || "기타",
      price: s.price,
      change_pct: s.change_pct,
    };
    const done = new Set<string>();
    for (const t of tags) {
      if (done.has(t.theme_no)) continue;
      done.add(t.theme_no);
      const g = groups.get(t.theme_no) ?? { tag: t, stocks: [] };
      g.stocks.push(stock);
      groups.set(t.theme_no, g);
    }
  }

  const themes: ThemeRankGroup[] = [...groups.values()]
    .filter((g) => g.stocks.length >= minStocks)
    .map(({ tag, stocks }) => ({
      theme_no: tag.theme_no,
      theme_name: tag.theme_name,
      count: stocks.length,
      avg_change_pct: round2(stocks.reduce((sum, s) => sum + s.change_pct, 0) / stocks.length),
      stocks: [...stocks].sort((a, b) => b.change_pct - a.change_pct || a.stock_name.localeCompare(b.stock_name, "ko")),
    }))
    .sort(
      (a, b) =>
        b.count - a.count || b.avg_change_pct - a.avg_change_pct || a.theme_name.localeCompare(b.theme_name, "ko"),
    );

  return { rising_count: hits.length, tagged_count: tagged, themes };
}

/**
 * 이 시각(KST 분) 이후의 당일 순위는 더 바뀌지 않는 값으로 봅니다.
 * 네이버 시세는 정규장(15:30) 뒤에도 넥스트레이드 애프터마켓(~20:00) 체결가로 계속 바뀌므로 20:05 부터.
 */
const FINAL_FROM_MINUTES = 20 * 60 + 5;
const OPEN_FROM_MINUTES = 9 * 60;

/** 이 거래일 순위가 더 바뀌지 않는 값인지 (지난 거래일이거나, 오늘 20:05 이후) */
export function isFinalTradeDate(tradeDate: string, now: Date = new Date()): boolean {
  const today = kstDate(now);
  if (tradeDate < today) return true;
  return tradeDate === today && kstClock(now).minutes >= FINAL_FROM_MINUTES;
}

/** 응답에 시세 날짜가 없을 때의 추정: 평일 09:00 이후면 오늘, 아니면 바로 앞 평일 (공휴일은 구분 못 함) */
export function guessTradeDate(now: Date = new Date()): string {
  const { weekday, minutes } = kstClock(now);
  if (weekday >= 1 && weekday <= 5 && minutes >= OPEN_FROM_MINUTES) return kstDate(now);
  const d = prevWeekday(kstYmd(now));
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}
