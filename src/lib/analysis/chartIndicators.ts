import type { ChartMarker, LinePoint, MaAlignment, OhlcvBar } from "@/types";
import { DOWN_COLOR, UP_COLOR } from "./chartColors";

/**
 * [Phase 3] 이동평균선 · 볼린저 밴드 (모두 코드 계산, LLM 미사용)
 * 입력 bars 는 날짜 오름차순이어야 합니다.
 */

export const MA_PERIODS = [5, 20, 60, 120] as const;
export const CROSS_LOOKBACK = 30;
export const BB_PERIOD = 20;
export const BB_K = 2;

/** 단순이동평균. 앞쪽 period-1 개 봉은 값이 없어 건너뜁니다. */
export function sma(bars: OhlcvBar[], period: number): LinePoint[] {
  const out: LinePoint[] = [];
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) out.push({ time: bars[i].time, value: round2(sum / period) });
  }
  return out;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export interface CrossEvent {
  time: string;
  kind: "GOLDEN" | "DEAD";
  /** 마지막 봉에서 몇 거래일 전인지 (0 = 오늘) */
  bars_ago: number;
}

/** 최근 lookback 거래일 안에서 단기선이 장기선을 위/아래로 뚫은 지점 */
export function findCrosses(
  bars: OhlcvBar[],
  short: LinePoint[],
  long: LinePoint[],
  lookback = CROSS_LOOKBACK,
): CrossEvent[] {
  const s = new Map(short.map((p) => [p.time, p.value]));
  const l = new Map(long.map((p) => [p.time, p.value]));
  const events: CrossEvent[] = [];
  const start = Math.max(1, bars.length - lookback);
  for (let i = start; i < bars.length; i++) {
    const s0 = s.get(bars[i - 1].time);
    const l0 = l.get(bars[i - 1].time);
    const s1 = s.get(bars[i].time);
    const l1 = l.get(bars[i].time);
    if (s0 === undefined || l0 === undefined || s1 === undefined || l1 === undefined) continue;
    const before = s0 - l0;
    const after = s1 - l1;
    if (before <= 0 && after > 0) events.push({ time: bars[i].time, kind: "GOLDEN", bars_ago: bars.length - 1 - i });
    else if (before >= 0 && after < 0) events.push({ time: bars[i].time, kind: "DEAD", bars_ago: bars.length - 1 - i });
  }
  return events;
}

export function crossMarkers(events: CrossEvent[]): ChartMarker[] {
  return events.map((e) =>
    e.kind === "GOLDEN"
      ? { time: e.time, position: "belowBar", shape: "arrowUp", color: UP_COLOR, text: "골든크로스" }
      : { time: e.time, position: "aboveBar", shape: "arrowDown", color: DOWN_COLOR, text: "데드크로스" },
  );
}

/** 마지막 봉 기준 정배열(5>20>60>120) / 역배열(5<20<60<120) / 혼조. 값이 없는 선은 빼고 판단 */
export function maAlignment(latest: (number | undefined)[]): { alignment: MaAlignment; used: number } {
  const vals = latest.filter((v): v is number => v !== undefined);
  if (vals.length < 3) return { alignment: "MIXED", used: vals.length };
  let bull = true;
  let bear = true;
  for (let i = 1; i < vals.length; i++) {
    if (!(vals[i - 1] > vals[i])) bull = false;
    if (!(vals[i - 1] < vals[i])) bear = false;
  }
  return { alignment: bull ? "BULL" : bear ? "BEAR" : "MIXED", used: vals.length };
}

export interface BollingerBands {
  upper: LinePoint[];
  middle: LinePoint[];
  lower: LinePoint[];
}

/** 20일 중심선 ± 2 표준편차(모표준편차) */
export function bollinger(bars: OhlcvBar[], period = BB_PERIOD, k = BB_K): BollingerBands {
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += bars[j].close;
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += (bars[j].close - mean) ** 2;
    const sd = Math.sqrt(sq / period);
    const t = bars[i].time;
    middle.push({ time: t, value: round2(mean) });
    upper.push({ time: t, value: round2(mean + k * sd) });
    lower.push({ time: t, value: round2(mean - k * sd) });
  }
  return { upper, middle, lower };
}

export interface BandEvent {
  time: string;
  kind: "BREAK_UP" | "BREAK_DOWN";
  bars_ago: number;
}

/** 종가가 상단 위로 / 하단 아래로 처음 나간 날 (연속 구간은 첫날만) */
export function bandBreaks(bars: OhlcvBar[], bands: BollingerBands): BandEvent[] {
  const up = new Map(bands.upper.map((p) => [p.time, p.value]));
  const lo = new Map(bands.lower.map((p) => [p.time, p.value]));
  const events: BandEvent[] = [];
  let prev: "UP" | "DOWN" | null = null;
  bars.forEach((b, i) => {
    const u = up.get(b.time);
    const l = lo.get(b.time);
    if (u === undefined || l === undefined) return;
    const state = b.close > u ? "UP" : b.close < l ? "DOWN" : null;
    if (state && state !== prev) {
      events.push({ time: b.time, kind: state === "UP" ? "BREAK_UP" : "BREAK_DOWN", bars_ago: bars.length - 1 - i });
    }
    prev = state;
  });
  return events;
}

export function bandMarkers(events: BandEvent[]): ChartMarker[] {
  return events.map((e) =>
    e.kind === "BREAK_UP"
      ? { time: e.time, position: "aboveBar", shape: "arrowUp", color: UP_COLOR, text: "상단 돌파" }
      : { time: e.time, position: "belowBar", shape: "arrowDown", color: DOWN_COLOR, text: "하단 이탈" },
  );
}
