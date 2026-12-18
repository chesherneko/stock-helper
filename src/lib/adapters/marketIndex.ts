import "server-only";
import type { IndexDay } from "@/lib/analysis/marketLight";
import { MarketDataError, getText, parseNum, signedRatio, toIsoDate } from "./marketData";

/**
 * [오늘의 후보] 코스피·코스닥 지수 일별 종가 (m.stock.naver.com, 정규장 기준).
 * 한 번에 60일까지 줘서(그보다 크게 부르면 빈 응답) 2쪽 = 약 120거래일을 받습니다. 지수당 2회.
 */

const PAGE_SIZE = 60;
const PAGES = 2;

export type IndexCode = "KOSPI" | "KOSDAQ";

interface RawIndexDay {
  localTradedAt?: unknown;
  closePrice?: unknown;
  fluctuationsRatio?: unknown;
  compareToPreviousPrice?: { name?: string; code?: string };
}

export function parseIndexDays(json: unknown): IndexDay[] {
  if (!Array.isArray(json)) throw new MarketDataError("네이버 금융 지수 시세 형식이 바뀌었어요.");
  const out: IndexDay[] = [];
  for (const r of json as RawIndexDay[]) {
    const date = toIsoDate(r?.localTradedAt);
    const close = parseNum(r?.closePrice);
    const change_pct = signedRatio(r?.fluctuationsRatio, r?.compareToPreviousPrice);
    if (date && close > 0 && Number.isFinite(change_pct)) out.push({ date, close, change_pct });
  }
  return out;
}

/** 지수 일별 종가 (오래된 → 최근, 날짜 중복 없음) */
export async function fetchIndexDays(code: IndexCode): Promise<IndexDay[]> {
  const byDate = new Map<string, IndexDay>();
  for (let page = 1; page <= PAGES; page++) {
    const text = await getText(
      "네이버 금융",
      `https://m.stock.naver.com/api/index/${code}/price?pageSize=${PAGE_SIZE}&page=${page}`,
      { referer: "https://m.stock.naver.com/" },
    );
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (err) {
      throw new MarketDataError("네이버 금융 지수 시세를 읽지 못했어요.", { cause: err });
    }
    const days = parseIndexDays(json);
    for (const d of days) if (!byDate.has(d.date)) byDate.set(d.date, d);
    if (days.length < PAGE_SIZE) break;
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
