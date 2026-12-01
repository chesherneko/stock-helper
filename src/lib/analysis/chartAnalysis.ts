import type {
  ChartLine,
  ChartMarker,
  ChartPreset,
  ChartRange,
  MaAlignment,
  OhlcvBar,
  OscillatorPanel,
  PriceLevel,
  SummaryPoint,
  VolumeProfile,
} from "@/types";
import { BB_COLORS, DOWN_COLOR, MA_COLORS, OSC_COLORS, UP_COLOR } from "./chartColors";
import { MA_PERIODS, bandBreaks, bandMarkers, bollinger, crossMarkers, findCrosses, maAlignment, sma, CROSS_LOOKBACK } from "./chartIndicators";
import { supportResistanceLevels, volumeProfile } from "./supportResistance";
import { PATTERN_LABEL, detectCandlePatterns, patternMarkers } from "./candlePatterns";
import { DEFAULT_RANGE, TIMEFRAMES, barsForRange } from "./chartTimeframe";
import {
  OSC_SIGNAL_LABEL,
  RSI,
  STOCH,
  oscMarkers,
  rsi,
  rsiSignals,
  rsiVerdict,
  stochSignals,
  stochVerdict,
  stochasticSlow,
  type OscSignal,
} from "./oscillators";
import { won } from "@/lib/format/money";

/**
 * [Phase 3] 프리셋별 오버레이 + 상단 1줄 해설 (100% 코드, LLM 미사용)
 * - 지표는 화면보다 긴 이력으로 계산해 120일선도 화면 처음부터 이어지게 하고,
 *   화면에는 고른 기간(3개월/6개월/1년)만 보냅니다.
 * - [Phase 6] 주봉을 고르면 일봉을 주 단위로 합친 뒤 같은 규칙으로 다시 계산합니다 (5주선·20주선 …).
 */

export const DISPLAY_MONTHS = 6;
const NEAR_PCT = 2; // 이 % 안이면 "근접"

export interface PresetResult {
  unit: "day" | "week";
  bars: OhlcvBar[];
  lines: ChartLine[];
  markers: ChartMarker[];
  levels: PriceLevel[];
  volume_profile: VolumeProfile | null;
  /** 하단 0~100 보조지표 패널 (스토캐스틱·RSI) */
  oscillator: OscillatorPanel | null;
  comment: string;
  /** 해설 배너에 한 줄씩 보여줄 항목 (모두 코드 계산) */
  points: SummaryPoint[];
  last_close: number;
  change_pct: number;
}

export function signedPct(v: number, digits = 1): string {
  const s = Math.abs(v).toFixed(digits);
  return v > 0 ? `+${s}%` : v < 0 ? `-${s}%` : `${s}%`;
}

function pctFrom(base: number, target: number): number {
  return base > 0 ? ((target - base) / base) * 100 : 0;
}

/** "2026-11-20" → "11월 20일" */
function md(time: string): string {
  const [, m, d] = time.split("-");
  return `${Number(m)}월 ${Number(d)}일`;
}

function ago(n: number, unit: "day" | "week" = "day"): string {
  if (unit === "week") return n === 0 ? "이번 주" : `${n}주 전`;
  return n === 0 ? "오늘" : `${n}거래일 전`;
}

/** 마지막 봉 날짜에서 months 개월 전 이후의 첫 봉 위치 (months = null 이면 처음부터) */
export function displayStartIndex(bars: OhlcvBar[], months: number | null = DISPLAY_MONTHS): number {
  if (!bars.length || months === null) return 0;
  const last = new Date(`${bars[bars.length - 1].time}T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() - months);
  const cutoff = last.toISOString().slice(0, 10);
  const idx = bars.findIndex((b) => b.time > cutoff);
  return idx < 0 ? 0 : idx;
}

const ALIGN_LABEL: Record<MaAlignment, string> = { BULL: "정배열", BEAR: "역배열", MIXED: "혼조(배열 없음)" };

export function analyzePreset(daily: OhlcvBar[], preset: ChartPreset, range: ChartRange = DEFAULT_RANGE): PresetResult {
  const tf = TIMEFRAMES[range];
  const unit = tf.unit;
  /** 이평선 이름 단위: 5일선 / 5주선 */
  const U = unit === "week" ? "주" : "일";
  const lookbackLabel = unit === "week" ? `최근 ${CROSS_LOOKBACK}주` : `최근 ${CROSS_LOOKBACK}거래일`;
  const allBars = barsForRange(daily, range);
  const start = displayStartIndex(allBars, tf.months);
  const bars = allBars.slice(start);
  const firstTime = bars[0]?.time ?? "";
  const inView = <T extends { time: string }>(arr: T[]) => arr.filter((p) => p.time >= firstTime);

  const last = allBars[allBars.length - 1];
  const lastClose = last?.close ?? 0;
  // 등락률은 봉 단위와 상관없이 항상 "전일 대비" (주봉이어도 마지막 두 거래일 일봉으로 계산)
  const dPrev = daily[daily.length - 2];
  const changePct = dPrev ? Math.round(pctFrom(dPrev.close, lastClose) * 100) / 100 : 0;
  const head = `현재가 ${won(lastClose)}`;

  const base: PresetResult = {
    unit,
    bars,
    lines: [],
    markers: [],
    levels: [],
    volume_profile: null,
    oscillator: null,
    comment: `${head} (전일 대비 ${signedPct(changePct, 2)})`,
    points: [],
    last_close: lastClose,
    change_pct: changePct,
  };
  if (!last) return { ...base, comment: "표시할 일봉이 없어요." };

  /** 항목들로 1줄 해설(접근성·AI 사실 문장용)도 함께 만듦 */
  const withPoints = (r: Partial<PresetResult>, points: SummaryPoint[]): PresetResult => ({
    ...base,
    ...r,
    points,
    comment: points.length ? `${head} — ${points.map((p) => `${p.label} ${p.value}`).join(" / ")}` : base.comment,
  });
  const dir = (v: number): SummaryPoint["tone"] => (v > 0 ? "up" : v < 0 ? "down" : "neutral");

  switch (preset) {
    case "ma": {
      const series = MA_PERIODS.map((p) => ({ period: p, points: sma(allBars, p) }));
      const latest = series.map((s) => {
        const lp = s.points[s.points.length - 1];
        return lp && lp.time === last.time ? lp.value : undefined;
      });
      const { alignment, used } = maAlignment(latest);
      const crosses = findCrosses(allBars, series[0].points, series[1].points, CROSS_LOOKBACK);
      const usedPeriods = MA_PERIODS.filter((_, i) => latest[i] !== undefined);
      const lines: ChartLine[] = series
        .filter((s) => s.points.length > 0) // 주봉에서 이력이 짧으면 120주선 등은 뺌
        .map((s) => ({
        id: `ma${s.period}`,
        name: `${s.period}${U}선`,
        color: MA_COLORS[s.period],
        width: s.period === 5 || s.period === 20 ? 2 : 1,
        style: 0,
        points: inView(s.points),
      }));
      if (used < 3) {
        return withPoints({ lines }, [{ label: "이동평균", value: "계산할 일봉이 부족해요", tone: "neutral" }]);
      }
      const points: SummaryPoint[] = [
        {
          label: "배열",
          value:
            alignment === "MIXED"
              ? ALIGN_LABEL.MIXED
              : `${ALIGN_LABEL[alignment]} (${usedPeriods.join(alignment === "BULL" ? " > " : " < ")}${U}선)`,
          tone: alignment === "BULL" ? "up" : alignment === "BEAR" ? "down" : "neutral",
        },
      ];
      const lastCross = crosses[crosses.length - 1];
      if (lastCross) {
        points.push({
          label: "최근 신호",
          value: `${lastCross.kind === "GOLDEN" ? "골든크로스" : "데드크로스"} · ${md(lastCross.time)} (${ago(lastCross.bars_ago, unit)})`,
          tone: lastCross.kind === "GOLDEN" ? "up" : "down",
        });
      }
      const ma20 = latest[1];
      if (ma20 !== undefined) {
        const gap = pctFrom(ma20, lastClose);
        points.push({ label: `20${U}선`, value: `${won(ma20)} · 현재가가 ${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? "위" : "아래"}`, tone: dir(gap) });
      }
      return withPoints({ lines, markers: crossMarkers(crosses) }, points);
    }

    case "bb": {
      const bands = bollinger(allBars);
      const events = inView(bandBreaks(allBars, bands));
      const u = bands.upper[bands.upper.length - 1];
      const m = bands.middle[bands.middle.length - 1];
      const l = bands.lower[bands.lower.length - 1];
      const r: Partial<PresetResult> = {
        lines: [
          { id: "bb_upper", name: "상단 밴드", color: BB_COLORS.band, width: 1, style: 0, points: inView(bands.upper) },
          { id: "bb_middle", name: `중심선(20${U})`, color: BB_COLORS.middle, width: 1, style: 2, points: inView(bands.middle) },
          { id: "bb_lower", name: "하단 밴드", color: BB_COLORS.band, width: 1, style: 0, points: inView(bands.lower) },
        ],
        markers: bandMarkers(events),
      };
      if (!(u && m && l && u.time === last.time)) {
        return withPoints(r, [{ label: "볼린저 밴드", value: "계산할 일봉이 부족해요", tone: "neutral" }]);
      }
      const width = m.value > 0 ? ((u.value - l.value) / m.value) * 100 : 0;
      const pos =
        lastClose > u.value
          ? { value: "상단 돌파 · 단기 과열 구간", tone: "up" as const }
          : lastClose < l.value
            ? { value: "하단 이탈 · 단기 과매도 구간", tone: "down" as const }
            : { value: lastClose >= m.value ? "밴드 안 · 중심선 위쪽" : "밴드 안 · 중심선 아래쪽", tone: "neutral" as const };
      return withPoints(r, [
        { label: "위치", ...pos },
        { label: "상단", value: `${won(u.value)} (${signedPct(pctFrom(lastClose, u.value))})`, tone: "neutral" },
        { label: "하단", value: `${won(l.value)} (${signedPct(pctFrom(lastClose, l.value))})`, tone: "neutral" },
        { label: "밴드폭", value: `${width.toFixed(1)}% (좁을수록 큰 움직임 전 단계)`, tone: "neutral" },
      ]);
    }

    case "sr": {
      const levels = supportResistanceLevels(bars, lastClose);
      const profile = volumeProfile(bars);
      const r1 = levels.find((x) => x.label === "1차 저항");
      const s1 = levels.find((x) => x.label === "1차 지지");
      const near = (lv: PriceLevel) => (Math.abs(lv.distance_pct) <= NEAR_PCT ? " · 근접" : "");
      const hi = Math.max(...bars.map((b) => b.high));
      const lo = Math.min(...bars.map((b) => b.low));
      const points: SummaryPoint[] = [
        r1
          ? { label: "1차 저항", value: `${won(r1.price)} (${signedPct(r1.distance_pct)})${near(r1)}`, tone: "up" }
          : { label: "저항선", value: `뚜렷한 선 없음 · ${tf.periodLabel} 최고가 ${won(hi)} (${signedPct(pctFrom(lastClose, hi))})`, tone: "neutral" },
        s1
          ? { label: "1차 지지", value: `${won(s1.price)} (${signedPct(s1.distance_pct)})${near(s1)}`, tone: "down" }
          : { label: "지지선", value: `뚜렷한 선 없음 · ${tf.periodLabel} 최저가 ${won(lo)} (${signedPct(pctFrom(lastClose, lo))})`, tone: "neutral" },
      ];
      if (profile) {
        const poc = profile.buckets[profile.max_index];
        points.push({ label: "최대 매물대", value: `${won(poc.price_from)} ~ ${won(poc.price_to)}`, tone: "neutral" });
      }
      return withPoints({ levels, volume_profile: profile }, points);
    }

    case "candle": {
      const hits = detectCandlePatterns(allBars, start);
      const recent = hits.filter((h) => h.bars_ago < CROSS_LOOKBACK);
      const latestHit = recent[recent.length - 1];
      const points: SummaryPoint[] = latestHit
        ? [
            {
              label: "최근 패턴",
              value: `${PATTERN_LABEL[latestHit.pattern]} · ${md(latestHit.time)} (${ago(latestHit.bars_ago, unit)})`,
              tone: latestHit.pattern === "BEARISH_ENGULFING" ? "down" : "up",
            },
            { label: lookbackLabel, value: `${recent.length}회 나타남`, tone: "neutral" },
          ]
        : [{ label: lookbackLabel, value: "핵심 캔들 패턴 없음", tone: "neutral" }];
      return withPoints({ markers: patternMarkers(hits) }, points);
    }

    case "stoch": {
      // 전체 이력으로 계산 → 화면 기간만 잘라 보냄 (3개월이어도 첫 봉부터 값이 있음)
      const st = stochasticSlow(allBars);
      const signals = stochSignals(st);
      const k = st.k[st.k.length - 1];
      const d = st.d[st.d.length - 1];
      const oscillator: OscillatorPanel = {
        kind: "stoch",
        title: `스토캐스틱 슬로우 (${STOCH.k}·${STOCH.slowK}·${STOCH.d})`,
        lines: [
          { id: "stoch_k", name: "Slow %K", color: OSC_COLORS.stochK, width: 2, style: 0, points: inView(st.k) },
          { id: "stoch_d", name: "Slow %D", color: OSC_COLORS.stochD, width: 2, style: 2, points: inView(st.d) },
        ],
        guides: [
          { value: STOCH.overbought, label: "과매수", color: UP_COLOR, style: 2 },
          { value: STOCH.oversold, label: "과매도", color: DOWN_COLOR, style: 2 },
        ],
        zones: [
          { from: STOCH.overbought, to: 100, tone: "up" },
          { from: 0, to: STOCH.oversold, tone: "down" },
        ],
        markers: oscMarkers(inView(signals)),
      };
      if (!(k && d && k.time === last.time && d.time === last.time)) {
        return withPoints({ oscillator }, [{ label: "스토캐스틱", value: `계산할 ${unit === "week" ? "주봉" : "일봉"}이 부족해요`, tone: "neutral" }]);
      }
      const v = stochVerdict(k.value, d.value, signals);
      const points: SummaryPoint[] = [
        { label: "현재", value: `Slow %K ${k.value.toFixed(1)} / %D ${d.value.toFixed(1)}`, tone: "neutral" },
        { label: "판단", value: v.text, tone: v.tone },
      ];
      const sig = lastSignal(signals);
      if (sig) points.push(signalPoint(sig, unit));
      return withPoints({ oscillator }, points);
    }

    case "rsi": {
      const line = rsi(allBars);
      const signals = rsiSignals(line);
      const r = line[line.length - 1];
      const oscillator: OscillatorPanel = {
        kind: "rsi",
        title: `RSI (${RSI.period})`,
        lines: [{ id: "rsi", name: `RSI(${RSI.period})`, color: OSC_COLORS.rsi, width: 2, style: 0, points: inView(line) }],
        guides: [
          { value: RSI.overbought, label: "과매수", color: UP_COLOR, style: 2 },
          { value: RSI.mid, label: "중립", color: OSC_COLORS.mid, style: 2 },
          { value: RSI.oversold, label: "과매도", color: DOWN_COLOR, style: 2 },
        ],
        zones: [
          { from: RSI.overbought, to: 100, tone: "up" },
          { from: 0, to: RSI.oversold, tone: "down" },
        ],
        markers: oscMarkers(inView(signals)),
      };
      if (!(r && r.time === last.time)) {
        return withPoints({ oscillator }, [{ label: "RSI", value: `계산할 ${unit === "week" ? "주봉" : "일봉"}이 부족해요`, tone: "neutral" }]);
      }
      const v = rsiVerdict(r.value, signals);
      const points: SummaryPoint[] = [
        { label: "현재", value: `RSI(${RSI.period}) ${r.value.toFixed(1)}`, tone: "neutral" },
        { label: "판단", value: v.text, tone: v.tone },
      ];
      const sig = lastSignal(signals);
      if (sig) points.push(signalPoint(sig, unit));
      return withPoints({ oscillator }, points);
    }

    case "none":
    default:
      return base;
  }
}

/** 최근 CROSS_LOOKBACK 봉 안의 마지막 신호 */
function lastSignal(signals: OscSignal[]): OscSignal | undefined {
  const s = signals[signals.length - 1];
  return s && s.bars_ago < CROSS_LOOKBACK ? s : undefined;
}

function signalPoint(s: OscSignal, unit: "day" | "week"): SummaryPoint {
  const up = s.kind === "STOCH_GOLDEN" || s.kind === "RSI_OVERSOLD_EXIT" || s.kind === "RSI_OVERBOUGHT_ENTER";
  return { label: "최근 신호", value: `${OSC_SIGNAL_LABEL[s.kind]} · ${md(s.time)} (${ago(s.bars_ago, unit)})`, tone: up ? "up" : "down" };
}

const FACT_PRESETS: { preset: ChartPreset; name: string }[] = [
  { preset: "ma", name: "이동평균선" },
  { preset: "sr", name: "지지·저항" },
  { preset: "bb", name: "볼린저 밴드" },
  { preset: "candle", name: "캔들 패턴" },
  { preset: "stoch", name: `스토캐스틱 슬로우 ${STOCH.k}·${STOCH.slowK}·${STOCH.d}, 과매수 ${STOCH.overbought}·과매도 ${STOCH.oversold}` },
  { preset: "rsi", name: `RSI ${RSI.period}, 과매수 ${RSI.overbought}·과매도 ${RSI.oversold}` },
];

/**
 * AI 쉬운 해설에 넘길 "사실" 문장. 모든 숫자는 여기서 코드로 계산하고,
 * AI 는 이 문장들을 쉬운 말로 풀어 쓰기만 합니다.
 */
export function chartFacts(allBars: OhlcvBar[]): string[] {
  const start = displayStartIndex(allBars);
  const bars = allBars.slice(start);
  const last = bars[bars.length - 1];
  if (!last || bars.length < 2) return [];
  const first = bars[0];
  const base = analyzePreset(allBars, "none");
  const hi = Math.max(...bars.map((b) => b.high));
  const lo = Math.min(...bars.map((b) => b.low));
  const avg = (arr: OhlcvBar[]) => arr.reduce((s, b) => s + b.volume, 0) / Math.max(1, arr.length);
  const vol5 = avg(allBars.slice(-5));
  const vol20 = avg(allBars.slice(-25, -5));
  const facts = [
    `기준일 ${md(last.time)}, 현재가 ${won(last.close)}, 전일 대비 ${signedPct(base.change_pct, 2)}`,
    `최근 6개월 등락 ${signedPct(pctFrom(first.close, last.close))} (${md(first.time)} ${won(first.close)} → ${won(last.close)})`,
    `6개월 최고가 ${won(hi)} (현재가 대비 ${signedPct(pctFrom(last.close, hi))}), 최저가 ${won(lo)} (${signedPct(pctFrom(last.close, lo))})`,
  ];
  if (vol20 > 0) facts.push(`최근 5일 평균 거래량은 그 전 20일 평균의 ${Math.round((vol5 / vol20) * 100)}%`);
  for (const { preset, name } of FACT_PRESETS) {
    for (const p of analyzePreset(allBars, preset).points) facts.push(`[${name}] ${p.label}: ${p.value}`);
  }
  return facts;
}
