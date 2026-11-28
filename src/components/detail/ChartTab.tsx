"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, LineChart, RotateCcw } from "lucide-react";
import type {
  CandlestickData,
  HistogramData,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  SeriesMarker,
  Time,
} from "lightweight-charts";
import type { ChartAnalysisResponse, ChartPreset, OhlcvBar, StockSearchItem } from "@/types";
import { CHART_PRESETS } from "@/types";
import { api } from "@/lib/client/api";
import { useChartTheme, type ChartTheme } from "@/lib/client/chartTheme";
import { formatKst } from "@/lib/client/useStockResource";
import { DOWN_COLOR, FLAT_COLOR, LEVEL_COLORS, UP_COLOR } from "@/lib/analysis/chartColors";
import { ErrorBox, NoticeList } from "./DetailCommon";
import { VolumeProfilePrimitive, type VolumeProfileColors } from "./volumeProfilePrimitive";

type LW = typeof import("lightweight-charts");

interface ChartApi {
  lw: LW;
  chart: IChartApi;
  candle: ISeriesApi<"Candlestick">;
  volume: ISeriesApi<"Histogram">;
  markers: ISeriesMarkersPluginApi<Time>;
}

/** 프리셋마다 새로 그렸다가 바꿀 때 모두 지우는 오버레이 */
interface Overlay {
  lines: ISeriesApi<"Line">[];
  priceLines: IPriceLine[];
  profile: VolumeProfilePrimitive | null;
}

function candleColor(b: OhlcvBar): string {
  return b.close > b.open ? UP_COLOR : b.close < b.open ? DOWN_COLOR : FLAT_COLOR;
}

function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function profileColors(theme: ChartTheme): VolumeProfileColors {
  return theme.dark
    ? { bar: "rgba(154, 163, 176, 0.22)", poc: "rgba(245, 158, 11, 0.45)" }
    : { bar: "rgba(107, 118, 132, 0.18)", poc: "rgba(245, 158, 11, 0.4)" };
}

function chartOptions(theme: ChartTheme, lw: LW) {
  return {
    layout: {
      background: { type: lw.ColorType.Solid, color: theme.bg },
      textColor: theme.muted,
      fontSize: Math.round(theme.fontSize * 0.75),
      fontFamily: theme.fontFamily,
    },
    grid: {
      vertLines: { color: hexAlphaSafe(theme.line, 0.6) },
      horzLines: { color: hexAlphaSafe(theme.line, 0.6) },
    },
    rightPriceScale: { borderColor: theme.line },
    timeScale: { borderColor: theme.line },
  };
}

function hexAlphaSafe(color: string, alpha: number): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? hexAlpha(color, alpha) : color;
}

const PRESET_LABEL: Record<ChartPreset, string> = {
  ma: "이동평균선 & 정배열",
  sr: "수평 지지·저항 & 매물대",
  bb: "볼린저 밴드",
  candle: "핵심 캔들 패턴",
  none: "캔들만",
};

export function ChartTab({ stock }: { stock: StockSearchItem }) {
  const theme = useChartTheme();
  const [preset, setPreset] = useState<ChartPreset>("ma");
  const [data, setData] = useState<ChartAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadSeq, setReloadSeq] = useState(0);

  const elRef = useRef<HTMLDivElement>(null);
  const [chartApi, setChartApi] = useState<ChartApi | null>(null);
  const overlayRef = useRef<Overlay>({ lines: [], priceLines: [], profile: null });
  const barsKeyRef = useRef("");
  /** 같은 종목에서 프리셋을 오갈 때 즉시 보여주기 위한 응답 보관 */
  const memoRef = useRef(new Map<ChartPreset, ChartAnalysisResponse>());

  // ── 데이터: 종목·프리셋이 바뀌면 /api/stocks/[code]/chart?preset= ──
  useEffect(() => {
    const memo = memoRef.current.get(preset);
    if (memo && reloadSeq === 0) {
      setData(memo);
      setError(null);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    api
      .getChart(stock.stock_code, preset, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        memoRef.current.set(preset, res);
        setData(res);
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "차트를 불러오지 못했어요.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [stock.stock_code, preset, reloadSeq]);

  // ── 차트 생성: 브라우저에서만 lightweight-charts(v5) 를 불러와 초기화 ──
  useEffect(() => {
    let disposed = false;
    let chart: IChartApi | null = null;
    let ro: ResizeObserver | null = null;
    void import("lightweight-charts").then((lw) => {
      const el = elRef.current;
      if (disposed || !el) return;
      const t = theme;
      chart = lw.createChart(el, {
        width: el.clientWidth,
        height: el.clientHeight,
        ...chartOptions(t, lw),
        rightPriceScale: { borderColor: t.line, scaleMargins: { top: 0.08, bottom: 0.26 } },
        timeScale: { borderColor: t.line, rightOffset: 3, fixLeftEdge: true, fixRightEdge: true },
        crosshair: { mode: lw.CrosshairMode.Normal },
        localization: {
          locale: "ko-KR",
          priceFormatter: (p: number) => Math.round(p).toLocaleString("ko-KR"),
        },
      });
      // v5 API: addSeries(정의, 옵션)
      const candle = chart.addSeries(lw.CandlestickSeries, {
        upColor: UP_COLOR,
        downColor: DOWN_COLOR,
        borderUpColor: UP_COLOR,
        borderDownColor: DOWN_COLOR,
        wickUpColor: UP_COLOR,
        wickDownColor: DOWN_COLOR,
        priceFormat: { type: "price", precision: 0, minMove: 1 },
      });
      const volume = chart.addSeries(lw.HistogramSeries, {
        priceScaleId: "volume",
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      const markers = lw.createSeriesMarkers(candle, []);

      ro = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) chart?.resize(Math.floor(width), Math.floor(height));
      });
      ro.observe(el);
      setChartApi({ lw, chart, candle, volume, markers });
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      overlayRef.current = { lines: [], priceLines: [], profile: null };
      barsKeyRef.current = "";
      chart?.remove();
      setChartApi(null);
    };
    // 테마 변경은 아래 effect 에서 applyOptions 로 반영 (차트를 다시 만들지 않음)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 다크모드·큰 글씨 즉시 동기화 ──
  useEffect(() => {
    if (!chartApi) return;
    chartApi.chart.applyOptions(chartOptions(theme, chartApi.lw));
    overlayRef.current.profile?.setColors(profileColors(theme));
  }, [chartApi, theme]);

  // ── 캔들 + 거래량 (일봉이 바뀔 때만 다시 넣음) ──
  useEffect(() => {
    if (!chartApi || !data) return;
    const key = `${data.stock_code}:${data.fetched_at}:${data.bars.length}`;
    if (barsKeyRef.current === key) return;
    barsKeyRef.current = key;
    chartApi.candle.setData(
      data.bars.map(
        (b): CandlestickData<Time> => {
          const c = candleColor(b);
          return { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, color: c, borderColor: c, wickColor: c };
        },
      ),
    );
    chartApi.volume.setData(
      data.bars.map((b): HistogramData<Time> => ({ time: b.time, value: b.volume, color: hexAlpha(candleColor(b), 0.45) })),
    );
    chartApi.chart.timeScale().fitContent();
  }, [chartApi, data]);

  // ── 프리셋 오버레이: 이전 선·수평선·마커·매물대를 모두 지운 뒤 새 프리셋만 그림 ──
  const clearOverlay = useCallback((a: ChartApi) => {
    const o = overlayRef.current;
    for (const s of o.lines) a.chart.removeSeries(s);
    for (const pl of o.priceLines) a.candle.removePriceLine(pl);
    if (o.profile) a.candle.detachPrimitive(o.profile);
    a.markers.setMarkers([]);
    overlayRef.current = { lines: [], priceLines: [], profile: null };
  }, []);

  useEffect(() => {
    if (!chartApi) return;
    clearOverlay(chartApi);
    // 응답이 아직 이전 프리셋이면 지운 상태로 둠 (잔상 방지)
    if (!data || data.preset !== preset || data.stock_code !== stock.stock_code) return;
    const { lw, chart, candle, markers } = chartApi;
    const o = overlayRef.current;
    for (const line of data.lines) {
      const s = chart.addSeries(lw.LineSeries, {
        color: line.color,
        lineWidth: line.width,
        lineStyle: line.style === 2 ? lw.LineStyle.Dashed : lw.LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      s.setData(line.points);
      o.lines.push(s);
    }
    for (const lv of data.levels) {
      o.priceLines.push(
        candle.createPriceLine({
          price: lv.price,
          color: LEVEL_COLORS[lv.kind],
          lineWidth: 2,
          lineStyle: lw.LineStyle.Dashed,
          axisLabelVisible: true,
          title: lv.label,
        }),
      );
    }
    if (data.volume_profile) {
      const p = new VolumeProfilePrimitive(data.volume_profile, profileColors(theme));
      candle.attachPrimitive(p);
      o.profile = p;
    }
    markers.setMarkers(
      [...data.markers]
        .sort((a, b) => a.time.localeCompare(b.time))
        .map((m): SeriesMarker<Time> => ({ time: m.time, position: m.position, shape: m.shape, color: m.color, text: m.text })),
    );
    // theme 는 매물대 생성 시점 색에만 쓰고, 이후 변경은 테마 effect 가 반영
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartApi, data, preset, stock.stock_code, clearOverlay]);

  const choose = (p: ChartPreset) => {
    setReloadSeq(0);
    setPreset(p);
  };
  const retry = () => {
    memoRef.current.delete(preset);
    setReloadSeq((n) => n + 1);
  };

  const showData = data && data.stock_code === stock.stock_code ? data : null;
  const current = showData && showData.preset === preset ? showData : null;

  return (
    <div className="flex flex-col gap-4">
      {/* 상단 바: 기법 선택 + 초기화 */}
      <div className="flex gap-2">
        <label htmlFor="chart-preset" className="sr-only">
          차트 분석 기법
        </label>
        <div className="relative min-w-0 flex-1">
          <select
            id="chart-preset"
            value={preset}
            onChange={(e) => choose(e.target.value as ChartPreset)}
            className="min-h-12 w-full appearance-none rounded-xl border border-line bg-surface-2 px-4 pr-10 text-base font-semibold"
          >
            {CHART_PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
            <option value="none" hidden>
              캔들만 보기 (초기화됨)
            </option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        </div>
        <button
          type="button"
          onClick={() => choose("none")}
          disabled={preset === "none"}
          className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-surface-2 px-4 font-semibold transition-colors hover:bg-surface-3 disabled:opacity-50"
        >
          <RotateCcw className="size-4" aria-hidden />
          초기화
        </button>
      </div>

      {/* 1줄 자동 해설 */}
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-14 items-start gap-2.5 rounded-2xl bg-surface-2 px-4 py-3"
      >
        <LineChart className="mt-1 size-5 shrink-0 text-muted" aria-hidden />
        {current ? (
          <p className="text-[1.0625rem] font-semibold leading-snug">{current.comment}</p>
        ) : error ? (
          <p className="text-base text-muted">해설을 만들 수 없어요.</p>
        ) : (
          <div className="flex-1 pt-1.5">
            <div className="skeleton h-4 w-10/12" />
          </div>
        )}
      </div>

      {error && !current && <ErrorBox message={error} onRetry={retry} />}

      {/* 캔들 차트 (컨테이너는 항상 유지 → 프리셋을 바꿔도 차트를 다시 만들지 않음) */}
      <div className={`relative ${error && !showData ? "hidden" : ""}`}>
        <div
          ref={elRef}
          role="img"
          aria-label={`${stock.stock_name} 최근 6개월 일봉 차트, ${PRESET_LABEL[preset]}`}
          className="h-[24rem] w-full overflow-hidden rounded-2xl border border-line"
        />
        {loading && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
            <span className="rounded-full bg-surface-2 px-3 py-1 text-sm font-semibold text-muted shadow-card">
              {showData ? "다시 계산하는 중…" : "일봉을 불러오는 중…"}
            </span>
          </div>
        )}
      </div>

      {current && <ChartLegend data={current} />}
      {current && <NoticeList notices={current.notices} />}
      {current && (
        <p className="text-sm leading-relaxed text-muted">
          최근 6개월 일봉 · {current.source === "naver" ? "네이버 금융" : "Yahoo Finance"} · {formatKst(current.fetched_at)} 받음
          {current.stale ? " (이전 시세)" : ""}. 선·표시는 정해진 계산 규칙으로 자동으로 그린 것이며 매매 추천이 아니에요.
        </p>
      )}
    </div>
  );
}

function Swatch({ color, dashed = false }: { color: string; dashed?: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-block w-5 border-t-[3px]"
      style={{ borderColor: color, borderTopStyle: dashed ? "dashed" : "solid" }}
    />
  );
}

/** 선 범례 + 지지·저항 가격 목록 + 매물대 설명 */
function ChartLegend({ data }: { data: ChartAnalysisResponse }) {
  const poc = data.volume_profile ? data.volume_profile.buckets[data.volume_profile.max_index] : null;
  if (!data.lines.length && !data.levels.length && !data.markers.length && !poc) return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      {data.lines.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[0.9375rem]">
          {data.lines.map((l) => (
            <li key={l.id} className="flex items-center gap-1.5">
              <Swatch color={l.color} dashed={l.style === 2} />
              {l.name}
            </li>
          ))}
        </ul>
      )}
      {data.levels.length > 0 && (
        <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {data.levels.map((lv) => (
            <li key={lv.label} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2">
              <span className="flex items-center gap-2 font-semibold">
                <Swatch color={LEVEL_COLORS[lv.kind]} dashed />
                {lv.label}
              </span>
              <span className="text-right tabular-nums">
                {lv.price.toLocaleString("ko-KR")}원{" "}
                <span className="text-sm text-muted">
                  ({lv.distance_pct > 0 ? "+" : ""}
                  {lv.distance_pct.toFixed(1)}% · {lv.touches}회)
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {poc && (
        <p className="flex items-center gap-2 text-[0.9375rem] text-muted">
          <span aria-hidden className="inline-block h-3 w-5 rounded-sm bg-amber-500/45" />
          차트 오른쪽 가로 막대 = 가격대별 거래량(매물대). 가장 많이 거래된 구간{" "}
          <strong className="font-semibold text-ink tabular-nums">
            {poc.price_from.toLocaleString("ko-KR")}~{poc.price_to.toLocaleString("ko-KR")}원
          </strong>
        </p>
      )}
      {data.markers.length > 0 && (
        <p className="text-[0.9375rem] text-muted">
          차트 위 화살표 {data.markers.length}개: 빨강 ▲ 상승 신호 · 파랑 ▼ 하락 신호
        </p>
      )}
    </div>
  );
}
