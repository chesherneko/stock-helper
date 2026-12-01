"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, CircleHelp, RotateCcw, Sparkles } from "lucide-react";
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
import type {
  ChartAiResponse,
  ChartAnalysisResponse,
  ChartMarker,
  ChartPreset,
  ChartRange,
  OhlcvBar,
  OscillatorPanel,
  StockSearchItem,
  SummaryPoint,
} from "@/types";
import { CHART_PRESETS, CHART_RANGES } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { Segmented } from "@/components/ui/Segmented";
import { checkTargets, describeStop, describeTarget } from "@/lib/analysis/priceTargets";
import { weekOfMonthLabel } from "@/lib/analysis/chartTimeframe";
import { api } from "@/lib/client/api";
import { useChartTheme, type ChartTheme } from "@/lib/client/chartTheme";
import { formatKst } from "@/lib/format/date";
import { DOWN_COLOR, FLAT_COLOR, LEVEL_COLORS, UP_COLOR } from "@/lib/analysis/chartColors";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { AutoRetryNote, ErrorBox, NoticeList, SourceTag } from "@/components/ui/Notice";
import { useAutoRetry } from "@/lib/client/useAutoRetry";
import { ChartHelpModal } from "./ChartHelpModal";
import { VolumeProfilePrimitive, type VolumeProfileColors } from "./volumeProfilePrimitive";
import { OscillatorZonesPrimitive, type OscZoneColors } from "./oscillatorZonesPrimitive";
import { won } from "@/lib/format/money";

type LW = typeof import("lightweight-charts");

interface ChartApi {
  lw: LW;
  chart: IChartApi;
  candle: ISeriesApi<"Candlestick">;
  volume: ISeriesApi<"Histogram">;
  markers: ISeriesMarkersPluginApi<Time>;
}

/** 하단 보조지표 패널(스토캐스틱·RSI): 거래량 아래 별도 칸(pane 1)에 그리고, 바꿀 때 칸째 지움 */
interface OscOverlay {
  series: ISeriesApi<"Line">[];
  markers: ISeriesMarkersPluginApi<Time> | null;
  zones: OscillatorZonesPrimitive | null;
}

/** 프리셋마다 새로 그렸다가 바꿀 때 모두 지우는 오버레이 */
interface Overlay {
  lines: ISeriesApi<"Line">[];
  priceLines: IPriceLine[];
  profile: VolumeProfilePrimitive | null;
  osc: OscOverlay | null;
}

const EMPTY_OVERLAY = (): Overlay => ({ lines: [], priceLines: [], profile: null, osc: null });

/** 보조지표 패널이 들어가는 칸 번호 (0 = 캔들·거래량) */
const OSC_PANE = 1;
/**
 * 캔들 칸 : 보조지표 칸 높이 비율. 컨테이너를 24rem → 35rem 으로 늘리면서 약 11rem 을 보조지표에 주므로
 * 캔들 칸 높이는 보조지표가 없을 때와 거의 같게 유지됩니다.
 */
const MAIN_STRETCH = 24;
const OSC_STRETCH = 11;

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

function oscZoneColors(theme: ChartTheme): OscZoneColors {
  return {
    up: theme.dark ? "rgba(229, 57, 53, 0.12)" : "rgba(229, 57, 53, 0.08)",
    down: theme.dark ? "rgba(30, 136, 229, 0.12)" : "rgba(30, 136, 229, 0.08)",
    text: theme.ink,
    textBg: hexAlphaSafe(theme.bg, 0.85),
    fontSize: Math.round(theme.fontSize * 0.8),
    fontFamily: theme.fontFamily,
  };
}

function chartOptions(theme: ChartTheme, lw: LW) {
  return {
    layout: {
      background: { type: lw.ColorType.Solid, color: theme.bg },
      textColor: theme.muted,
      fontSize: Math.round(theme.fontSize * 0.75),
      fontFamily: theme.fontFamily,
      panes: { separatorColor: theme.line, separatorHoverColor: hexAlphaSafe(theme.line, 0.6), enableResize: false },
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

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/** lightweight-charts 의 Time(문자열·BusinessDay·초 단위 숫자) → "2026년 4월 6일 (월)" */
function formatChartDate(time: Time, unit: "day" | "week"): string {
  let y: number, m: number, d: number;
  if (typeof time === "string") {
    [y, m, d] = time.split("-").map(Number);
  } else if (typeof time === "number") {
    const dt = new Date(time * 1000);
    [y, m, d] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
  } else {
    ({ year: y, month: m, day: d } = time);
  }
  if (unit === "week") return weekOfMonthLabel(y, m, d);
  const wd = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}년 ${m}월 ${d}일 (${wd})`;
}

const RANGE_LABEL: Record<ChartRange, string> = {
  "3m": "최근 3개월 일봉",
  "6m": "최근 6개월 일봉",
  "1y": "최근 1년 일봉",
  weekly: "전체 기간 주봉",
};

const PRESET_LABEL: Record<ChartPreset, string> = {
  ma: "이동평균선 & 정배열",
  sr: "수평 지지·저항 & 매물대",
  bb: "볼린저 밴드",
  candle: "핵심 캔들 패턴",
  stoch: "스토캐스틱 슬로우 (8·2·3)",
  rsi: "RSI (9)",
  none: "캔들만",
};

export function ChartTab({ stock }: { stock: StockSearchItem }) {
  const theme = useChartTheme();
  const [preset, setPreset] = useState<ChartPreset>("ma");
  const [range, setRange] = useState<ChartRange>("6m");
  const { getWatchItem } = useApp();
  const watch = getWatchItem(stock.stock_code);
  const targetPrice = watch?.target_price ?? null;
  const stopPrice = watch?.stop_price ?? null;
  const [data, setData] = useState<ChartAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadSeq, setReloadSeq] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  const elRef = useRef<HTMLDivElement>(null);
  const [chartApi, setChartApi] = useState<ChartApi | null>(null);
  const overlayRef = useRef<Overlay>(EMPTY_OVERLAY());
  const barsKeyRef = useRef("");
  /** [Phase 6] 내 목표가·손절가 점선 (프리셋과 무관하게 항상 표시) */
  const watchLinesRef = useRef<IPriceLine[]>([]);
  /** 같은 종목에서 프리셋·기간을 오갈 때 즉시 보여주기 위한 응답 보관 (키: 프리셋:기간) */
  const memoRef = useRef(new Map<string, ChartAnalysisResponse>());
  const memoKey = `${preset}:${range}`;
  /** 십자선 날짜 표기용 (차트는 한 번만 만들기 때문에 ref 로 최신 값을 읽음) */
  const unitRef = useRef<"day" | "week">("day");
  unitRef.current = data?.unit ?? "day";

  // ── 데이터: 종목·프리셋·기간이 바뀌면 /api/stocks/[code]/chart?preset=&range= ──
  useEffect(() => {
    const memo = memoRef.current.get(memoKey);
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
      .getChart(stock.stock_code, preset, range, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        memoRef.current.set(memoKey, res);
        setData(res);
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "차트를 불러오지 못했어요.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [stock.stock_code, preset, range, memoKey, reloadSeq]);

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
        // 양 끝 고정: 첫 봉 왼쪽·마지막 봉 오른쪽 빈 공간으로 밀리지 않고, 전체 기간보다 더 줄어들지 않음
        // minBarSpacing: 손가락으로 줄여도 봉이 점처럼 작아지지 않도록 최소 간격(px)
        timeScale: { borderColor: t.line, fixLeftEdge: true, fixRightEdge: true, minBarSpacing: 3 },
        crosshair: { mode: lw.CrosshairMode.Normal },
        localization: {
          locale: "ko-KR",
          priceFormatter: (p: number) => Math.round(p).toLocaleString("ko-KR"),
          // 십자선 아래 날짜: 기본값 "06 4월 '26" 대신 "2026년 4월 6일 (월)" / 주봉은 "… 주"
          timeFormatter: (time: Time) => formatChartDate(time, unitRef.current),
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
      overlayRef.current = EMPTY_OVERLAY();
      watchLinesRef.current = [];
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
    overlayRef.current.osc?.zones?.setColors(oscZoneColors(theme));
  }, [chartApi, theme]);

  // ── 캔들 + 거래량 (일봉이 바뀔 때만 다시 넣음) ──
  useEffect(() => {
    if (!chartApi || !data) return;
    const key = `${data.stock_code}:${data.range}:${data.fetched_at}:${data.bars.length}`;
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
    if (o.osc) {
      o.osc.markers?.detach();
      if (o.osc.zones) o.osc.series[0]?.detachPrimitive(o.osc.zones);
      for (const s of o.osc.series) a.chart.removeSeries(s);
    }
    // 빈 칸은 보통 자동으로 사라지지만, 혹시 남아 있으면 지워 캔들 칸 높이를 원래대로
    while (a.chart.panes().length > 1) a.chart.removePane(a.chart.panes().length - 1);
    overlayRef.current = EMPTY_OVERLAY();
  }, []);

  useEffect(() => {
    if (!chartApi) return;
    clearOverlay(chartApi);
    // 응답이 아직 이전 프리셋이면 지운 상태로 둠 (잔상 방지)
    if (!data || data.preset !== preset || data.range !== range || data.stock_code !== stock.stock_code) return;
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
    markers.setMarkers(toSeriesMarkers(data.markers));
    if (data.oscillator) o.osc = drawOscillator(chartApi, data.oscillator, theme);
    // theme 는 매물대 생성 시점 색에만 쓰고, 이후 변경은 테마 effect 가 반영
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartApi, data, preset, range, stock.stock_code, clearOverlay]);

  // ── [Phase 6] 내 기준선: 목표가(빨간 점선) · 손절가(파란 점선), 프리셋과 무관하게 항상 ──
  useEffect(() => {
    if (!chartApi) return;
    const { lw, candle } = chartApi;
    for (const pl of watchLinesRef.current) candle.removePriceLine(pl);
    watchLinesRef.current = [];
    const add = (price: number | null, color: string, title: string) => {
      if (!price) return;
      watchLinesRef.current.push(
        candle.createPriceLine({
          price,
          color,
          lineWidth: 2,
          lineStyle: lw.LineStyle.Dashed,
          axisLabelVisible: true,
          title,
        }),
      );
    };
    add(targetPrice, UP_COLOR, "목표가");
    add(stopPrice, DOWN_COLOR, "손절가");
  }, [chartApi, targetPrice, stopPrice]);

  const choose = (p: ChartPreset) => {
    setReloadSeq(0);
    setPreset(p);
  };
  const chooseRange = (r: ChartRange) => {
    setReloadSeq(0);
    setRange(r);
  };
  const retry = () => {
    memoRef.current.delete(memoKey);
    setReloadSeq((n) => n + 1);
  };

  const showData = data && data.stock_code === stock.stock_code ? data : null;
  const current = showData && showData.preset === preset && showData.range === range ? showData : null;
  const oscShown = !!current?.oscillator;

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
          onClick={() => setHelpOpen(true)}
          aria-label="분석 기법 설명 보기"
          aria-haspopup="dialog"
          className="flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 font-semibold transition-colors hover:bg-surface-2"
        >
          <CircleHelp className="size-5" aria-hidden />
          <span className="hidden sm:inline">설명</span>
        </button>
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

      {/* [Phase 6] 기간·주봉 전환 (같은 일봉을 다시 계산 → 외부 요청 없음) */}
      <Segmented<ChartRange> label="차트 기간" value={range} onChange={chooseRange} items={CHART_RANGES} />

      <ChartHelpModal open={helpOpen} initial={preset} onClose={closeHelp} />

      {/* 자동 해설: 현재가 + 항목별 한 줄씩 (코드 계산) */}
      <SummaryCard
        data={current}
        failed={!!error && !current}
        preset={preset}
        targetPrice={targetPrice}
        stopPrice={stopPrice}
      />

      {error && !current && <ErrorBox message={error} onRetry={retry} />}

      {/* 캔들 차트 (컨테이너는 항상 유지 → 프리셋을 바꿔도 차트를 다시 만들지 않음) */}
      <div className={`relative ${error && !showData ? "hidden" : ""}`}>
        <div
          ref={elRef}
          role="img"
          aria-label={`${stock.stock_name} ${RANGE_LABEL[range]} 차트, ${PRESET_LABEL[preset]}${
            oscShown ? ", 아래 칸에 보조지표" : ""
          }`}
          className={`${oscShown ? "h-[35rem]" : "h-[24rem]"} w-full overflow-hidden rounded-2xl border border-line`}
        />
        {loading && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
            <span className="rounded-full bg-surface-2 px-3 py-1 text-sm font-semibold text-muted shadow-card">
              {showData ? "다시 계산하는 중…" : "시세를 불러오는 중…"}
            </span>
          </div>
        )}
      </div>

      {current && <ChartLegend data={current} />}
      {showData && <AiExplain code={stock.stock_code} />}
      {current && <NoticeList notices={current.notices} />}
      {current && (
        <p className="text-sm leading-relaxed text-muted">
          {RANGE_LABEL[current.range]} · {current.source === "naver" ? "네이버 금융" : "Yahoo Finance"} · {formatKst(current.fetched_at)} 받음
          {current.stale ? " (이전 시세)" : ""}. 선·표시는 정해진 계산 규칙으로 자동으로 그린 것이며 매매 추천이 아니에요.
        </p>
      )}
    </div>
  );
}

function toSeriesMarkers(list: ChartMarker[]): SeriesMarker<Time>[] {
  return [...list]
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((m): SeriesMarker<Time> => ({ time: m.time, position: m.position, shape: m.shape, color: m.color, text: m.text }));
}

/**
 * 스토캐스틱·RSI 를 거래량 아래 별도 칸에 그림.
 * 같은 차트의 다른 칸이라 시간축(스크롤·확대)은 라이브러리가 캔들과 똑같이 맞춰 줍니다.
 */
function drawOscillator(a: ChartApi, osc: OscillatorPanel, theme: ChartTheme): OscOverlay {
  const { lw, chart } = a;
  // 0~100 고정 눈금 (값이 몰려 있어도 늘리지 않음)
  const fixed = () => ({ priceRange: { minValue: 0, maxValue: 100 } });
  const series = osc.lines.map((line) => {
    const s = chart.addSeries(
      lw.LineSeries,
      {
        color: line.color,
        lineWidth: line.width,
        lineStyle: line.style === 2 ? lw.LineStyle.Dashed : lw.LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
        autoscaleInfoProvider: fixed,
        priceFormat: { type: "price", precision: 1, minMove: 0.1 },
      },
      OSC_PANE,
    );
    s.setData(line.points);
    return s;
  });
  const first = series[0];
  if (!first) return { series, markers: null, zones: null };
  first.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.06 } });
  for (const g of osc.guides) {
    first.createPriceLine({
      price: g.value,
      color: g.color,
      lineWidth: 1,
      lineStyle: g.style === 2 ? lw.LineStyle.Dashed : lw.LineStyle.Solid,
      axisLabelVisible: true,
      title: "",
    });
  }
  const zones = new OscillatorZonesPrimitive(osc.zones, osc.title, oscZoneColors(theme));
  first.attachPrimitive(zones);
  // 글자는 가장 최근 신호에만 달아 겹치지 않게 (나머지는 화살표·동그라미만, 뜻은 아래 범례)
  const sorted = toSeriesMarkers(osc.markers);
  const markers = lw.createSeriesMarkers(
    first,
    sorted.map((m, i) => (i === sorted.length - 1 ? m : { ...m, text: "" })),
  );
  const panes = chart.panes();
  panes[0]?.setStretchFactor(MAIN_STRETCH);
  panes[OSC_PANE]?.setStretchFactor(OSC_STRETCH);
  return { series, markers, zones };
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
  const osc = data.oscillator;
  if (!data.lines.length && !data.levels.length && !data.markers.length && !poc && !osc) return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      {osc && <OscLegend osc={osc} />}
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
                {won(lv.price)}{" "}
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
            {poc.price_from.toLocaleString("ko-KR")}~{won(poc.price_to)}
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

/** 하단 보조지표 칸 범례: 선 + 기준선 + 신호 표시 설명 */
function OscLegend({ osc }: { osc: OscillatorPanel }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[0.9375rem] font-semibold">
        아래 칸: {osc.title} <span className="font-normal text-muted">(0~100)</span>
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[0.9375rem]">
        {osc.lines.map((l) => (
          <li key={l.id} className="flex items-center gap-1.5">
            <Swatch color={l.color} dashed={l.style === 2} />
            {l.name}
            {l.points.length > 0 && (
              <strong className="font-semibold tabular-nums">{l.points[l.points.length - 1].value.toFixed(1)}</strong>
            )}
          </li>
        ))}
        {osc.guides.map((g) => (
          <li key={g.value} className="flex items-center gap-1.5 text-muted">
            <Swatch color={g.color} dashed />
            {g.value} {g.label}
          </li>
        ))}
      </ul>
      <p className="text-[0.9375rem] text-muted">
        {osc.markers.length > 0
          ? `아래 칸 화살표 ${osc.markers.length}개: 빨강 ▲ 반등 신호 · 파랑 ▼ 주의 신호${osc.kind === "rsi" ? " · 빨간 동그라미 과열" : ""}`
          : "이 기간에는 아래 칸 신호가 없어요."}
      </p>
    </div>
  );
}

const TONE_CLASS: Record<SummaryPoint["tone"], string> = { up: "text-up", down: "text-down", neutral: "text-ink" };

function SummaryCard({
  data,
  failed,
  preset,
  targetPrice,
  stopPrice,
}: {
  data: ChartAnalysisResponse | null;
  failed: boolean;
  preset: ChartPreset;
  targetPrice: number | null;
  stopPrice: number | null;
}) {
  const check = data ? checkTargets(data.last_close, targetPrice, stopPrice) : null;
  return (
    <section role="status" aria-live="polite" aria-label="차트 자동 해설" className="rounded-2xl bg-surface-2 p-4">
      {data ? (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[0.9375rem] text-muted">현재가</span>
            <span className="text-2xl font-bold tracking-tight tabular-nums">{won(data.last_close)}</span>
            <ChangeRate rate={data.change_pct} className="text-base" />
            <span className="text-sm text-muted">전일 대비</span>
          </div>
          {check && (check.targetGapPct !== null || check.stopGapPct !== null) && (
            <div className="mt-2 flex flex-wrap gap-2 text-[0.9375rem]">
              {targetPrice && check.targetGapPct !== null && (
                <span className="flex flex-wrap items-center gap-x-1.5 rounded-lg bg-surface px-2.5 py-1 shadow-card">
                  <Swatch color={UP_COLOR} dashed />
                  <span className="text-muted">목표가</span>
                  <span className="font-semibold tabular-nums">{won(targetPrice)}</span>
                  <span className="font-bold text-up">
                    {check.targetHit ? "🎯 " : ""}
                    {describeTarget(check)}
                  </span>
                </span>
              )}
              {stopPrice && check.stopGapPct !== null && (
                <span className="flex flex-wrap items-center gap-x-1.5 rounded-lg bg-surface px-2.5 py-1 shadow-card">
                  <Swatch color={DOWN_COLOR} dashed />
                  <span className="text-muted">손절가</span>
                  <span className="font-semibold tabular-nums">{won(stopPrice)}</span>
                  <span className="font-bold text-down">
                    {check.stopHit ? "⚠️ " : ""}
                    {describeStop(check)}
                  </span>
                </span>
              )}
            </div>
          )}
          {data.points.length > 0 ? (
            <dl className="mt-3 divide-y divide-line border-t border-line">
              {data.points.map((p) => (
                <div key={p.label} className="flex items-start justify-between gap-4 py-2.5">
                  <dt className="shrink-0 pt-px text-[0.9375rem] text-muted">{p.label}</dt>
                  <dd className={`text-right text-[1.0625rem] font-semibold leading-snug break-keep ${TONE_CLASS[p.tone]}`}>{p.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            preset === "none" && <p className="mt-2 text-[0.9375rem] text-muted">위에서 분석 기법을 고르면 여기에 해설이 나와요.</p>
          )}
        </>
      ) : failed ? (
        <p className="text-base text-muted">해설을 만들 수 없어요.</p>
      ) : (
        <div className="space-y-2.5" aria-busy="true">
          <div className="skeleton h-7 w-48" />
          <div className="skeleton h-4 w-10/12" />
          <div className="skeleton h-4 w-8/12" />
        </div>
      )}
    </section>
  );
}

/** AI 쉬운 해설: 버튼을 눌렀을 때만 요청 (Gemini 사용량 절약) */
function AiExplain({ code }: { code: string }) {
  const [res, setRes] = useState<ChartAiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      setRes(await api.getChartAi(code));
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI 해설을 불러오지 못했어요.");
    } finally {
      setLoading(false);
    }
  };
  const autoRetry = useAutoRetry(!!res && !res.ok && !!res.retry, () => void run(), code);

  if (!res || !res.ok) {
    return (
      <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold">AI 쉬운 해설</h3>
            <p className="text-[0.9375rem] text-muted break-keep">
              이동평균선, 지지·저항, 볼린저 밴드, 캔들 패턴, 스토캐스틱, RSI를 한꺼번에 살펴보고
              <br />
              지금 흐름, 눈여겨볼 가격, 주의할 점을 쉬운 말 3줄로 정리해 드려요.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void run()}
            disabled={loading}
            className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 font-semibold text-on-primary hover:opacity-90 disabled:opacity-60"
          >
            <Sparkles className={`size-4 ${loading ? "animate-pulse" : ""}`} aria-hidden />
            {loading ? "해설 만드는 중…" : "AI로 풀어보기"}
          </button>
        </div>
        <AutoRetryNote state={autoRetry} busy={loading} />
        {(error || res?.notice) && <NoticeList notices={[error ?? res?.notice ?? ""]} />}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <div className="flex items-center gap-2">
        <h3 className="text-lg font-bold">AI 쉬운 해설</h3>
        <SourceTag ai />
      </div>
      <ol className="space-y-2.5">
        {res.lines.map((l, i) => (
          <li key={i} className="flex gap-3 text-base leading-relaxed">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-sm font-bold tabular-nums">
              {i + 1}
            </span>
            <span className="pt-0.5 break-keep">{l}</span>
          </li>
        ))}
      </ol>
      <details className="text-sm text-muted">
        <summary className="cursor-pointer select-none py-1 hover:text-ink">AI에게 준 계산 결과 {res.facts.length}개 보기</summary>
        <ul className="mt-1 space-y-1 border-l-2 border-line pl-3">
          {res.facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </details>
      <p className="text-sm text-muted">
        숫자는 모두 코드가 계산한 값이고, AI는 그 값을 쉬운 말로 옮기기만 해요. 예측이나 매매 추천이 아니에요.
      </p>
    </section>
  );
}
