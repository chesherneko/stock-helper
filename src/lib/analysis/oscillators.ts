import type { ChartMarker, LinePoint, OhlcvBar } from "@/types";
import { DOWN_COLOR, UP_COLOR } from "./chartColors";
import { round1 } from "@/lib/math";

/**
 * 0~100 모멘텀 보조지표: 스토캐스틱 슬로우 · RSI (모두 코드 계산, LLM 미사용)
 * 입력 bars 는 날짜 오름차순. 화면 기간과 상관없이 전체 이력으로 계산한 뒤 호출하는 쪽에서 잘라 씁니다.
 */

/** 스토캐스틱 슬로우 설정 (아버지 요청값 8·2·3, 기준 80/20) */
export const STOCH = { k: 8, slowK: 2, d: 3, overbought: 80, oversold: 20 } as const;
/** RSI 설정 (9봉, 기준 70/30, 중립 50) */
export const RSI = { period: 9, overbought: 70, mid: 50, oversold: 30 } as const;
/** 신호가 "방금" 나온 것으로 보는 봉 수 (0 = 마지막 봉 … 2 = 2봉 전) */
export const RECENT_BARS = 3;

/** 값 배열(null 은 아직 계산 불가)의 단순이동평균. 앞쪽 null 구간은 건너뛰고 이어서 계산 */
function smaOf(values: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = values.map(() => null);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null) {
      sum = 0;
      count = 0;
      continue;
    }
    sum += v;
    count++;
    if (count > period) sum -= values[i - period] as number;
    if (count >= period) out[i] = sum / period;
  }
  return out;
}

function toPoints(bars: OhlcvBar[], values: (number | null)[]): LinePoint[] {
  const out: LinePoint[] = [];
  values.forEach((v, i) => {
    if (v !== null) out.push({ time: bars[i].time, value: round1(v) });
  });
  return out;
}

export interface StochasticSlow {
  /** Slow %K = Fast %K 의 slowK 봉 단순이평 */
  k: LinePoint[];
  /** Slow %D = Slow %K 의 d 봉 단순이평 */
  d: LinePoint[];
}

/**
 * 스토캐스틱 슬로우
 * Fast %K = (종가 − 최근 k봉 최저가) / (최근 k봉 최고가 − 최저가) × 100
 * 최고가 = 최저가(가격이 전혀 안 움직임)이면 50(가운데)으로 둡니다.
 */
export function stochasticSlow(bars: OhlcvBar[], k: number = STOCH.k, slowK: number = STOCH.slowK, d: number = STOCH.d): StochasticSlow {
  const fast: (number | null)[] = bars.map((b, i) => {
    if (i < k - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - k + 1; j <= i; j++) {
      hi = Math.max(hi, bars[j].high);
      lo = Math.min(lo, bars[j].low);
    }
    return hi > lo ? ((b.close - lo) / (hi - lo)) * 100 : 50;
  });
  const slow = smaOf(fast, slowK);
  const sig = smaOf(slow, d);
  return { k: toPoints(bars, slow), d: toPoints(bars, sig) };
}

/**
 * RSI (와일더 방식)
 * 첫 값 = 처음 period 봉 상승폭·하락폭의 단순평균, 이후 평균 = (이전 평균 × (period−1) + 오늘 값) / period.
 * RSI = 상승평균 / (상승평균 + 하락평균) × 100. 둘 다 0(가격 변화 없음)이면 50.
 */
export function rsi(bars: OhlcvBar[], period: number = RSI.period): LinePoint[] {
  const out: LinePoint[] = [];
  if (period <= 0 || bars.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const ch = bars[i].close - bars[i - 1].close;
    if (ch > 0) gain += ch;
    else loss -= ch;
  }
  gain /= period;
  loss /= period;
  const value = () => (gain + loss === 0 ? 50 : (gain / (gain + loss)) * 100);
  out.push({ time: bars[period].time, value: round1(value()) });
  for (let i = period + 1; i < bars.length; i++) {
    const ch = bars[i].close - bars[i - 1].close;
    gain = (gain * (period - 1) + Math.max(ch, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-ch, 0)) / period;
    out.push({ time: bars[i].time, value: round1(value()) });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 신호
// ─────────────────────────────────────────────────────────────

export type OscSignalKind =
  /** 스토캐스틱: 과매도(20 이하) 근처에서 %K 가 %D 를 위로 */
  | "STOCH_GOLDEN"
  /** 스토캐스틱: 과매수(80 이상) 근처에서 %K 가 %D 를 아래로 */
  | "STOCH_DEAD"
  /** RSI: 30 아래에서 위로 다시 올라옴 */
  | "RSI_OVERSOLD_EXIT"
  /** RSI: 70 을 위로 뚫음 (과열 진입) */
  | "RSI_OVERBOUGHT_ENTER"
  /** RSI: 70 위에 있다가 아래로 꺾임 */
  | "RSI_OVERBOUGHT_EXIT";

export interface OscSignal {
  time: string;
  kind: OscSignalKind;
  /** 마지막 봉에서 몇 봉 전인지 (0 = 마지막 봉) */
  bars_ago: number;
}

/**
 * 스토캐스틱 골든·데드크로스. 교차한 봉 또는 그 직전 RECENT_BARS 봉 안에 %K 가
 * 과매도(≤20) / 과매수(≥80)에 있었던 경우만 신호로 봅니다 (중간 구간의 잦은 교차는 뺌).
 */
export function stochSignals(st: StochasticSlow): OscSignal[] {
  const kMap = new Map(st.k.map((p) => [p.time, p.value]));
  const rows = st.d
    .map((p) => ({ time: p.time, d: p.value, k: kMap.get(p.time) }))
    .filter((r): r is { time: string; d: number; k: number } => r.k !== undefined);
  const allK = st.k;
  const kIndex = new Map(allK.map((p, i) => [p.time, i]));
  const lastTime = allK[allK.length - 1]?.time;
  const lastIdx = lastTime ? kIndex.get(lastTime)! : 0;
  const out: OscSignal[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    const before = a.k - a.d;
    const after = b.k - b.d;
    const ki = kIndex.get(b.time)!;
    const recentK = allK.slice(Math.max(0, ki - RECENT_BARS), ki + 1).map((p) => p.value);
    if (before <= 0 && after > 0 && Math.min(...recentK) <= STOCH.oversold) {
      out.push({ time: b.time, kind: "STOCH_GOLDEN", bars_ago: lastIdx - ki });
    } else if (before >= 0 && after < 0 && Math.max(...recentK) >= STOCH.overbought) {
      out.push({ time: b.time, kind: "STOCH_DEAD", bars_ago: lastIdx - ki });
    }
  }
  return out;
}

/** RSI 기준선 돌파: 30 상향 재돌파, 70 상향 돌파, 70 하향 이탈 */
export function rsiSignals(line: LinePoint[]): OscSignal[] {
  const out: OscSignal[] = [];
  const last = line.length - 1;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1].value;
    const b = line[i].value;
    const at = { time: line[i].time, bars_ago: last - i };
    if (a < RSI.oversold && b >= RSI.oversold) out.push({ ...at, kind: "RSI_OVERSOLD_EXIT" });
    if (a < RSI.overbought && b >= RSI.overbought) out.push({ ...at, kind: "RSI_OVERBOUGHT_ENTER" });
    else if (a >= RSI.overbought && b < RSI.overbought) out.push({ ...at, kind: "RSI_OVERBOUGHT_EXIT" });
  }
  return out;
}

const MARKER: Record<OscSignalKind, Omit<ChartMarker, "time">> = {
  STOCH_GOLDEN: { position: "belowBar", shape: "arrowUp", color: UP_COLOR, text: "골든" },
  STOCH_DEAD: { position: "aboveBar", shape: "arrowDown", color: DOWN_COLOR, text: "데드" },
  RSI_OVERSOLD_EXIT: { position: "belowBar", shape: "arrowUp", color: UP_COLOR, text: "30 돌파" },
  RSI_OVERBOUGHT_ENTER: { position: "aboveBar", shape: "circle", color: UP_COLOR, text: "과열" },
  RSI_OVERBOUGHT_EXIT: { position: "aboveBar", shape: "arrowDown", color: DOWN_COLOR, text: "70 이탈" },
};

/** 하단 지표선 위에 찍을 마커 */
export function oscMarkers(signals: OscSignal[]): ChartMarker[] {
  return signals.map((s) => ({ time: s.time, ...MARKER[s.kind] }));
}

// ─────────────────────────────────────────────────────────────
// 1줄 판단 문구 (SPEC 3장 예시 그대로)
// ─────────────────────────────────────────────────────────────

export interface OscVerdict {
  text: string;
  tone: "up" | "down" | "neutral";
}

const recentOf = (signals: OscSignal[], kind: OscSignalKind) =>
  signals.some((s) => s.kind === kind && s.bars_ago < RECENT_BARS);

/** 마지막 %K·%D 와 최근 신호로 상태 문구 */
export function stochVerdict(k: number, d: number, signals: OscSignal[]): OscVerdict {
  if (recentOf(signals, "STOCH_GOLDEN")) return { text: `과매도(${STOCH.oversold}) 구간에서 골든크로스 발생, 단기 반등 신호`, tone: "up" };
  if (recentOf(signals, "STOCH_DEAD")) return { text: `과매수(${STOCH.overbought}) 구간에서 데드크로스 발생, 단기 하락 주의`, tone: "down" };
  if (k >= STOCH.overbought) return { text: `과매수(${STOCH.overbought}) 구간 진입, 단기 과열 주의`, tone: "up" };
  if (k <= STOCH.oversold) return { text: `과매도(${STOCH.oversold}) 구간, 반등 신호(골든크로스) 기다리는 중`, tone: "down" };
  return k >= d
    ? { text: `중립 구간(${STOCH.oversold}~${STOCH.overbought})에서 상승 흐름 유지`, tone: "up" }
    : { text: `중립 구간(${STOCH.oversold}~${STOCH.overbought})에서 하락 흐름`, tone: "down" };
}

/** 마지막 RSI 값과 최근 기준선 돌파로 상태 문구 */
export function rsiVerdict(value: number, signals: OscSignal[]): OscVerdict {
  if (value >= RSI.overbought) {
    return recentOf(signals, "RSI_OVERBOUGHT_ENTER")
      ? { text: `과매수(${RSI.overbought}) 기준선 돌파, 단기 과열 및 차익실현 주의`, tone: "up" }
      : { text: `과매수(${RSI.overbought}) 구간 유지, 단기 과열 및 차익실현 주의`, tone: "up" };
  }
  if (recentOf(signals, "RSI_OVERBOUGHT_EXIT")) return { text: `과매수(${RSI.overbought}) 아래로 꺾임, 차익실현 매물 주의`, tone: "down" };
  if (value <= RSI.oversold) return { text: `과매도(${RSI.oversold}) 구간, 반등 신호 기다리는 중`, tone: "down" };
  if (recentOf(signals, "RSI_OVERSOLD_EXIT")) return { text: `과매도(${RSI.oversold}) 선 상향 돌파, 단기 저점 매수세 유입`, tone: "up" };
  return value >= RSI.mid
    ? { text: `기준선(${RSI.mid}) 위 강세 영역 유지 중`, tone: "up" }
    : { text: `기준선(${RSI.mid}) 아래 약세 영역`, tone: "down" };
}

export const OSC_SIGNAL_LABEL: Record<OscSignalKind, string> = {
  STOCH_GOLDEN: "과매도 골든크로스",
  STOCH_DEAD: "과매수 데드크로스",
  RSI_OVERSOLD_EXIT: "30 상향 돌파",
  RSI_OVERBOUGHT_ENTER: "70 상향 돌파(과열)",
  RSI_OVERBOUGHT_EXIT: "70 하향 이탈",
};
