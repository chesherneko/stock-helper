import type { IndexLightFacts, MarketLight, MarketLightResult } from "@/types";
import { round2 } from "@/lib/math";

/**
 * [오늘의 후보] 시장 신호등 — 코스피·코스닥 정규장 종가와 이동평균선만으로 판정 (100% 코드).
 *  - 초록: 두 지수 모두 20일선 위 + 20일선이 5거래일 전보다 높음
 *  - 빨강: 한 지수라도 60일선 아래에서 20일선이 꺾임(5거래일 전보다 낮음), 또는 그날 −3% 이하
 *  - 노랑: 그 밖의 모든 경우 (지수 자료를 못 받았을 때 포함)
 */

export interface IndexDay {
  date: string; // YYYY-MM-DD
  close: number;
  change_pct: number;
}

export const DROP_PCT = -3;
export const MAX_PICKS: Record<MarketLight, number> = { GREEN: 8, YELLOW: 5, RED: 3 };

function smaAt(closes: number[], end: number, period: number): number | null {
  if (end - period + 1 < 0) return null;
  let s = 0;
  for (let i = end - period + 1; i <= end; i++) s += closes[i];
  return s / period;
}

/** 일별 지수(오래된 → 최근) → 근거 수치. 25일보다 짧으면 null */
export function indexFacts(name: IndexLightFacts["name"], days: IndexDay[]): IndexLightFacts | null {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const closes = sorted.map((d) => d.close);
  const last = closes.length - 1;
  const ma20 = smaAt(closes, last, 20);
  const ma20_prev = smaAt(closes, last - 5, 20);
  if (ma20 === null || ma20_prev === null) return null;
  const ma60 = smaAt(closes, last, 60);
  return {
    name,
    date: sorted[last].date,
    close: closes[last],
    change_pct: sorted[last].change_pct,
    ma20: round2(ma20),
    ma60: ma60 === null ? null : round2(ma60),
    ma20_prev: round2(ma20_prev),
  };
}

const fmt = (v: number) => v.toLocaleString("ko-KR", { maximumFractionDigits: 2 });

export function judgeMarketLight(indices: IndexLightFacts[]): MarketLightResult {
  if (indices.length === 0) {
    return { light: "YELLOW", reasons: ["지수 자료를 받지 못해 노랑(조심)으로 두었어요."], indices };
  }
  const reasons: string[] = [];
  let red = false;
  let allGreen = indices.length === 2;
  for (const f of indices) {
    const above20 = f.close > f.ma20;
    const rising = f.ma20 > f.ma20_prev;
    const below60 = f.ma60 !== null && f.close < f.ma60;
    if (!(above20 && rising)) allGreen = false;
    if (f.change_pct <= DROP_PCT) {
      red = true;
      reasons.push(`${f.name} 지수가 하루 ${fmt(f.change_pct)}% 내렸어요.`);
    }
    if (below60 && !rising) {
      red = true;
      reasons.push(`${f.name} 지수가 60일선(${fmt(f.ma60!)}) 아래이고 20일선도 내려가는 중이에요.`);
    }
    reasons.push(
      `${f.name} ${fmt(f.close)}: 20일선 ${fmt(f.ma20)} ${above20 ? "위" : "아래"}, 20일선 ${rising ? "오르는 중" : "내려가는 중"}${
        f.ma60 !== null ? `, 60일선 ${fmt(f.ma60)} ${below60 ? "아래" : "위"}` : ""
      }`,
    );
  }
  const light: MarketLight = red ? "RED" : allGreen ? "GREEN" : "YELLOW";
  return { light, reasons, indices };
}
