import type { ChartLine, ChartMarker, ChartPreset, MaAlignment, OhlcvBar, PriceLevel, VolumeProfile } from "@/types";
import { BB_COLORS, MA_COLORS } from "./chartColors";
import { MA_PERIODS, bandBreaks, bandMarkers, bollinger, crossMarkers, findCrosses, maAlignment, sma, CROSS_LOOKBACK } from "./chartIndicators";
import { supportResistanceLevels, volumeProfile } from "./supportResistance";
import { PATTERN_LABEL, detectCandlePatterns, patternMarkers } from "./candlePatterns";

/**
 * [Phase 3] 프리셋별 오버레이 + 상단 1줄 해설 (100% 코드, LLM 미사용)
 * - 지표는 6개월보다 긴 이력(최대 약 1년)으로 계산해 120일선도 화면 처음부터 이어지게 하고,
 *   화면에는 최근 6개월만 보냅니다.
 */

export const DISPLAY_MONTHS = 6;
const NEAR_PCT = 2; // 이 % 안이면 "근접"

export interface PresetResult {
  bars: OhlcvBar[];
  lines: ChartLine[];
  markers: ChartMarker[];
  levels: PriceLevel[];
  volume_profile: VolumeProfile | null;
  comment: string;
  last_close: number;
  change_pct: number;
}

export function won(n: number): string {
  return `${Math.round(n).toLocaleString("ko-KR")}원`;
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

function ago(n: number): string {
  return n === 0 ? "오늘" : `${n}거래일 전`;
}

/** 마지막 봉 날짜에서 months 개월 전 이후의 첫 봉 위치 */
export function displayStartIndex(bars: OhlcvBar[], months = DISPLAY_MONTHS): number {
  if (!bars.length) return 0;
  const last = new Date(`${bars[bars.length - 1].time}T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() - months);
  const cutoff = last.toISOString().slice(0, 10);
  const idx = bars.findIndex((b) => b.time > cutoff);
  return idx < 0 ? 0 : idx;
}

const ALIGN_LABEL: Record<MaAlignment, string> = { BULL: "정배열", BEAR: "역배열", MIXED: "혼조(배열 없음)" };

export function analyzePreset(allBars: OhlcvBar[], preset: ChartPreset): PresetResult {
  const start = displayStartIndex(allBars);
  const bars = allBars.slice(start);
  const firstTime = bars[0]?.time ?? "";
  const inView = <T extends { time: string }>(arr: T[]) => arr.filter((p) => p.time >= firstTime);

  const last = allBars[allBars.length - 1];
  const prev = allBars[allBars.length - 2];
  const lastClose = last?.close ?? 0;
  const changePct = prev ? Math.round(pctFrom(prev.close, lastClose) * 100) / 100 : 0;
  const head = `현재가 ${won(lastClose)}`;

  const base: PresetResult = {
    bars,
    lines: [],
    markers: [],
    levels: [],
    volume_profile: null,
    comment: `${head} (전일 대비 ${signedPct(changePct, 2)})`,
    last_close: lastClose,
    change_pct: changePct,
  };
  if (!last) return { ...base, comment: "표시할 일봉이 없어요." };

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
      const alignText =
        alignment === "MIXED"
          ? ALIGN_LABEL.MIXED
          : `${ALIGN_LABEL[alignment]}(${usedPeriods.join(alignment === "BULL" ? ">" : "<")}일선)`;
      const ma20 = latest[1];
      const parts = [alignText];
      const lastCross = crosses[crosses.length - 1];
      if (lastCross) {
        parts.push(`${lastCross.kind === "GOLDEN" ? "골든크로스" : "데드크로스"}(5·20일) ${md(lastCross.time)}, ${ago(lastCross.bars_ago)}`);
      } else if (ma20 !== undefined) {
        parts.push(`20일선 ${won(ma20)} ${lastClose >= ma20 ? "위" : "아래"} (${signedPct(pctFrom(ma20, lastClose))})`);
      }
      return {
        ...base,
        lines: series.map((s) => ({
          id: `ma${s.period}`,
          name: `${s.period}일선`,
          color: MA_COLORS[s.period],
          width: s.period === 5 || s.period === 20 ? 2 : 1,
          style: 0,
          points: inView(s.points),
        })),
        markers: crossMarkers(crosses),
        comment: used < 3 ? `${head} — 이동평균을 계산할 일봉이 부족해요` : `${head} — ${parts.join(" / ")}`,
      };
    }

    case "bb": {
      const bands = bollinger(allBars);
      const events = inView(bandBreaks(allBars, bands));
      const u = bands.upper[bands.upper.length - 1];
      const m = bands.middle[bands.middle.length - 1];
      const l = bands.lower[bands.lower.length - 1];
      let comment = `${head} — 볼린저 밴드를 계산할 일봉이 부족해요`;
      if (u && m && l && u.time === last.time) {
        const width = m.value > 0 ? ((u.value - l.value) / m.value) * 100 : 0;
        const pos =
          lastClose > u.value
            ? `상단(${won(u.value)}) 돌파 — 단기 과열 구간`
            : lastClose < l.value
              ? `하단(${won(l.value)}) 이탈 — 단기 과매도 구간`
              : `상단 ${won(u.value)}(${signedPct(pctFrom(lastClose, u.value))}) / 하단 ${won(l.value)}(${signedPct(pctFrom(lastClose, l.value))})`;
        comment = `${head} — ${pos} · 밴드폭 ${width.toFixed(1)}%`;
      }
      return {
        ...base,
        lines: [
          { id: "bb_upper", name: "상단 밴드", color: BB_COLORS.band, width: 1, style: 0, points: inView(bands.upper) },
          { id: "bb_middle", name: "중심선(20일)", color: BB_COLORS.middle, width: 1, style: 2, points: inView(bands.middle) },
          { id: "bb_lower", name: "하단 밴드", color: BB_COLORS.band, width: 1, style: 0, points: inView(bands.lower) },
        ],
        markers: bandMarkers(events),
        comment,
      };
    }

    case "sr": {
      const levels = supportResistanceLevels(bars, lastClose);
      const profile = volumeProfile(bars);
      const r1 = levels.find((x) => x.label === "1차 저항");
      const s1 = levels.find((x) => x.label === "1차 지지");
      const near = (lv: PriceLevel) => Math.abs(lv.distance_pct) <= NEAR_PCT;
      const parts: string[] = [];
      const hi = Math.max(...bars.map((b) => b.high));
      const lo = Math.min(...bars.map((b) => b.low));
      if (r1) parts.push(`1차 저항선(${won(r1.price)}, ${signedPct(r1.distance_pct)})${near(r1) ? " 근접" : ""}`);
      else parts.push(`뚜렷한 저항선 없음(6개월 최고가 ${won(hi)}, ${signedPct(pctFrom(lastClose, hi))})`);
      if (s1) parts.push(`1차 지지선 ${won(s1.price)}(${signedPct(s1.distance_pct)})${near(s1) ? " 근접" : ""}`);
      else parts.push(`뚜렷한 지지선 없음(6개월 최저가 ${won(lo)}, ${signedPct(pctFrom(lastClose, lo))})`);
      // 1줄을 넘기지 않도록 매물대는 수평선이 하나도 없을 때만 해설에 넣음 (범례에는 항상 표시)
      if (profile && !r1 && !s1) {
        const poc = profile.buckets[profile.max_index];
        parts.push(`최대 매물대 ${won(poc.price_from)}~${won(poc.price_to)}`);
      }
      return { ...base, levels, volume_profile: profile, comment: `${head} — ${parts.join(" / ")}` };
    }

    case "candle": {
      const hits = detectCandlePatterns(allBars, start);
      const recent = hits.filter((h) => h.bars_ago < CROSS_LOOKBACK);
      const latestHit = recent[recent.length - 1];
      const comment = latestHit
        ? `${head} — 최근 패턴: ${md(latestHit.time)} ${PATTERN_LABEL[latestHit.pattern]}(${ago(latestHit.bars_ago)})` +
          (recent.length > 1 ? ` · 최근 30거래일 ${recent.length}회` : "")
        : `${head} — 최근 30거래일 안에 핵심 캔들 패턴이 없어요`;
      return { ...base, markers: patternMarkers(hits), comment };
    }

    case "none":
    default:
      return base;
  }
}
