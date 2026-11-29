"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ECharts } from "echarts/core";
import type { HeatmapItem, HeatmapMarketFilter, HeatmapResponse, HeatmapSizeBy, SectorSummary } from "@/types";
import { marketLabel } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { useMediaQuery, WIDE_QUERY } from "@/lib/client/useMediaQuery";
import { useHeatmap } from "@/lib/client/useHeatmap";
import { useChartTheme, type ChartTheme } from "@/lib/client/chartTheme";
import { heatColor, SATURATION_PCT } from "@/lib/client/heatColor";
import { formatKrwShort } from "@/lib/format/money";
import { Segmented } from "@/components/ui/Segmented";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList } from "@/components/detail/DetailCommon";
import { MarketFilter, MarketRefresh } from "./MarketCommon";

const SIZE_ITEMS: { value: HeatmapSizeBy; label: string }[] = [
  { value: "trading_value", label: "거래대금 기준" },
  { value: "market_cap", label: "시가총액 기준" },
];

function pctText(v: number): string {
  return `${v > 0 ? "▲" : v < 0 ? "▼" : "-"} ${Math.abs(v).toFixed(2)}%`;
}

function metricOf(i: { trading_value: number; market_cap: number }, by: HeatmapSizeBy) {
  return by === "trading_value" ? i.trading_value : i.market_cap;
}

function sectorMetric(s: SectorSummary, by: HeatmapSizeBy) {
  return by === "trading_value" ? s.total_trading_value : s.total_market_cap;
}

/** 장 시작 전처럼 거래대금이 모두 0이면 시가총액으로 대신 그림 */
function effectiveSizeBy(data: HeatmapResponse, wanted: HeatmapSizeBy): HeatmapSizeBy {
  if (wanted === "trading_value" && data.items.every((i) => i.trading_value <= 0)) return "market_cap";
  return wanted;
}

// ─────────────────────────────────────────────────────────────
// ECharts 는 브라우저에서만 불러와 초기화 (SSR 안전)
// ─────────────────────────────────────────────────────────────
async function loadEcharts() {
  const [core, charts, components, renderers] = await Promise.all([
    import("echarts/core"),
    import("echarts/charts"),
    import("echarts/components"),
    import("echarts/renderers"),
  ]);
  core.use([charts.TreemapChart, components.TooltipComponent, renderers.CanvasRenderer]);
  return core;
}

interface LeafNode {
  name: string;
  value: number;
  item: HeatmapItem;
  itemStyle: { color: string };
  label?: { show: boolean };
}

function tooltipHtml(theme: ChartTheme, i: HeatmapItem): string {
  const color = i.change_pct > 0 ? "#E53935" : i.change_pct < 0 ? "#1E88E5" : "#6B7280";
  const row = (k: string, v: string) =>
    `<div style="display:flex;justify-content:space-between;gap:16px"><span style="color:${theme.muted}">${k}</span><b>${v}</b></div>`;
  return (
    `<div style="min-width:180px">` +
    `<div style="font-weight:700;font-size:1.05em;margin-bottom:4px">${i.stock_name} <span style="color:${theme.muted};font-weight:400">${i.stock_code}</span></div>` +
    `<div style="color:${theme.muted};margin-bottom:6px">${marketLabel(i.market)} · ${i.custom_sector}</div>` +
    row("현재가", `${i.price.toLocaleString("ko-KR")}원`) +
    `<div style="display:flex;justify-content:space-between;gap:16px"><span style="color:${theme.muted}">등락률</span><b style="color:${color}">${pctText(i.change_pct)}</b></div>` +
    row("거래대금", formatKrwShort(i.trading_value)) +
    row("시가총액", formatKrwShort(i.market_cap)) +
    `<div style="color:${theme.muted};margin-top:6px;font-size:0.9em">누르면 오른쪽에 상세가 열려요</div></div>`
  );
}

function buildOption(data: HeatmapResponse, sizeBy: HeatmapSizeBy, theme: ChartTheme) {
  const fs = theme.fontSize;
  const bySector = new Map<string, HeatmapItem[]>();
  for (const i of data.items) {
    const list = bySector.get(i.custom_sector) ?? [];
    list.push(i);
    bySector.set(i.custom_sector, list);
  }
  const sectors = [...data.sectors].sort((a, b) => sectorMetric(b, sizeBy) - sectorMetric(a, sizeBy));
  const total = data.items.reduce((sum, i) => sum + Math.max(1, metricOf(i, sizeBy)), 0);
  // 너무 작은 타일은 글자를 숨김 (큰 글씨 모드면 기준을 키움). 호버 툴팁으로는 그대로 확인 가능
  const minShare = 0.006 * (fs / 16) ** 2;
  const tree = sectors.map((s) => ({
    name: s.sector,
    value: Math.max(1, sectorMetric(s, sizeBy)),
    sector: s,
    children: (bySector.get(s.sector) ?? []).map(
      (i): LeafNode => ({
        name: i.stock_name,
        value: Math.max(1, metricOf(i, sizeBy)),
        item: i,
        itemStyle: { color: heatColor(i.change_pct, SATURATION_PCT[i.market]) },
        ...(Math.max(1, metricOf(i, sizeBy)) / total < minShare ? { label: { show: false } } : {}),
      }),
    ),
  }));

  return {
    // 면적 기준·테마를 바꿀 때 중간 상태(글자 겹침)가 보이지 않도록 애니메이션 없이 바로 그림
    animation: false,
    tooltip: {
      confine: true,
      backgroundColor: theme.bg,
      borderColor: theme.line,
      padding: [10, 12],
      textStyle: { color: theme.ink, fontSize: Math.round(fs * 0.875), fontFamily: theme.fontFamily },
      extraCssText: "border-radius:12px;box-shadow:0 12px 32px -8px rgb(0 0 0 / 0.25);",
      formatter: (p: { data?: { item?: HeatmapItem; sector?: SectorSummary } }) => {
        if (p.data?.item) return tooltipHtml(theme, p.data.item);
        const s = p.data?.sector;
        if (!s) return "";
        return `<b>${s.sector}</b> · ${s.count}종목<br/>평균 ${pctText(s.avg_change_pct)} · 거래대금 ${formatKrwShort(s.total_trading_value)}`;
      },
    },
    series: [
      {
        type: "treemap",
        animation: false,
        data: tree,
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        sort: "desc",
        label: {
          show: true,
          fontFamily: theme.fontFamily,
          overflow: "truncate",
          ellipsis: "…",
          formatter: (p: { name: string; data: LeafNode }) =>
            p.data?.item ? `{n|${p.name}}\n{p|${pctText(p.data.item.change_pct)}}` : p.name,
          rich: {
            n: { fontSize: Math.round(fs * 0.8125), fontWeight: 600, color: "#fff", lineHeight: Math.round(fs * 1.15) },
            p: { fontSize: Math.round(fs * 0.75), color: "#fff", lineHeight: Math.round(fs * 1.05) },
          },
        },
        upperLabel: { show: false },
        levels: [
          // 0: 전체(루트)
          { itemStyle: { borderWidth: 0, gapWidth: 4, borderColor: theme.bg } },
          // 1: 섹터 그룹 (머리글)
          {
            itemStyle: { color: theme.surface3, borderColor: theme.surface3, borderWidth: 2, gapWidth: 1 },
            upperLabel: {
              show: true,
              height: Math.round(fs * 1.75),
              color: theme.ink,
              fontWeight: 700,
              fontSize: Math.round(fs * 0.8125),
              fontFamily: theme.fontFamily,
              formatter: (p: { data: { sector?: SectorSummary } }) =>
                p.data?.sector ? `${p.data.sector.sector}  ${pctText(p.data.sector.avg_change_pct)}` : "",
            },
            emphasis: { itemStyle: { borderColor: theme.muted } },
          },
          // 2: 종목 타일
          {
            itemStyle: { borderColor: theme.surface3, borderWidth: 1, gapWidth: 0 },
            emphasis: { itemStyle: { borderColor: theme.ink, borderWidth: 2 } },
          },
        ],
      },
    ],
  };
}

function Treemap({ data, sizeBy }: { data: HeatmapResponse; sizeBy: HeatmapSizeBy }) {
  const { selectStock } = useApp();
  const theme = useChartTheme();
  const elRef = useRef<HTMLDivElement>(null);
  const [chart, setChart] = useState<ECharts | null>(null);
  const selectRef = useRef(selectStock);
  selectRef.current = selectStock;

  useEffect(() => {
    let disposed = false;
    let inst: ECharts | null = null;
    let ro: ResizeObserver | null = null;
    void loadEcharts().then((echarts) => {
      const el = elRef.current;
      if (disposed || !el) return;
      inst = echarts.init(el, undefined, { renderer: "canvas" });
      inst.on("click", (p) => {
        const item = (p.data as { item?: HeatmapItem } | undefined)?.item;
        if (item) {
          selectRef.current({
            stock_code: item.stock_code,
            stock_name: item.stock_name,
            market: item.market,
            custom_sector: item.custom_sector,
          });
        }
      });
      ro = new ResizeObserver(() => inst?.resize());
      ro.observe(el);
      setChart(inst);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      inst?.dispose();
      setChart(null);
    };
  }, []);

  // 데이터·면적 기준·다크모드·큰 글씨가 바뀌면 즉시 다시 그림
  useEffect(() => {
    if (!chart) return;
    chart.setOption(buildOption(data, sizeBy, theme) as never, { notMerge: true });
  }, [chart, data, sizeBy, theme]);

  return (
    <div
      ref={elRef}
      role="img"
      aria-label={`시장 히트맵: ${data.items.length}개 종목, 섹터 ${data.sectors.length}개`}
      className="h-[min(70vh,42rem)] min-h-[26rem] w-full overflow-hidden rounded-2xl bg-surface"
    />
  );
}

/** 900px 미만: 섹터 대표 타일 + 누르면 아래에 종목 목록 */
function SectorTiles({ data, sizeBy }: { data: HeatmapResponse; sizeBy: HeatmapSizeBy }) {
  const { selectStock, selected } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const sectors = useMemo(
    () => [...data.sectors].sort((a, b) => sectorMetric(b, sizeBy) - sectorMetric(a, sizeBy)).slice(0, 10),
    [data.sectors, sizeBy],
  );
  const members = useMemo(
    () =>
      open
        ? data.items.filter((i) => i.custom_sector === open).sort((a, b) => metricOf(b, sizeBy) - metricOf(a, sizeBy))
        : [],
    [data.items, open, sizeBy],
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {sectors.map((s, idx) => {
          const on = open === s.sector;
          return (
            <button
              key={s.sector}
              type="button"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : s.sector)}
              className={`flex min-h-24 flex-col justify-between rounded-xl p-3 text-left text-white transition-[outline] ${
                idx === 0 ? "col-span-2 sm:col-span-1" : ""
              } ${on ? "outline-3 outline-offset-2 outline-ink" : ""}`}
              style={{ background: heatColor(s.avg_change_pct, s.saturation_pct) }}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[1.0625rem] font-bold">{s.sector}</span>
                <span className="shrink-0 text-sm opacity-90">{s.count}종목</span>
              </span>
              <span>
                <span className="block text-lg font-bold tabular-nums">{pctText(s.avg_change_pct)}</span>
                <span className="block text-sm tabular-nums opacity-95">
                  {sizeBy === "trading_value" ? "거래대금" : "시총"} {formatKrwShort(sectorMetric(s, sizeBy))}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {open && (
        <section aria-label={`${open} 종목`} className="rounded-2xl border border-line">
          <h3 className="border-b border-line px-4 py-3 text-lg font-bold">
            {open} <span className="text-base font-semibold text-muted">{members.length}종목</span>
          </h3>
          <ul className="divide-y divide-line">
            {members.map((i) => (
              <li key={i.stock_code}>
                <button
                  type="button"
                  onClick={() =>
                    selectStock({
                      stock_code: i.stock_code,
                      stock_name: i.stock_name,
                      market: i.market,
                      custom_sector: i.custom_sector,
                    })
                  }
                  aria-current={selected?.stock_code === i.stock_code ? "true" : undefined}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[1.0625rem] font-semibold">{i.stock_name}</span>
                    <span className="block text-sm text-muted tabular-nums">
                      {marketLabel(i.market)} · 거래대금 {formatKrwShort(i.trading_value)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-base font-semibold tabular-nums">{i.price.toLocaleString("ko-KR")}원</span>
                    <ChangeRate rate={i.change_pct} className="text-sm" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Legend({ market }: { market: HeatmapMarketFilter }) {
  const text =
    market === "KOSPI" ? "코스피 ±5%에서 가장 진함" : market === "KOSDAQ" ? "코스닥 ±10%에서 가장 진함" : "코스피 ±5% · 코스닥 ±10%에서 가장 진함";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      <span className="flex items-center gap-1.5">
        <span className="tabular-nums">하락</span>
        <span
          aria-hidden
          className="h-2.5 w-28 rounded-full"
          style={{ background: `linear-gradient(90deg, ${heatColor(-1, 1)}, ${heatColor(-0.5, 1)}, ${heatColor(0, 1)}, ${heatColor(0.5, 1)}, ${heatColor(1, 1)})` }}
        />
        <span>상승</span>
      </span>
      <span>{text}</span>
    </div>
  );
}

export function MarketHeatmap() {
  const isWide = useMediaQuery(WIDE_QUERY, true);
  const [sizeBy, setSizeBy] = useState<HeatmapSizeBy>("trading_value");
  const [market, setMarket] = useState<HeatmapMarketFilter>("ALL");
  const { autoRefreshTick } = useApp();
  const { data, error, loading, refreshing, refresh, retry } = useHeatmap(market, autoRefreshTick);
  const by = data ? effectiveSizeBy(data, sizeBy) : sizeBy;

  return (
    <section aria-label="시장 히트맵" className="flex flex-col gap-3 px-2">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="타일 크기 기준" value={sizeBy} onChange={setSizeBy} items={SIZE_ITEMS} />
        <MarketFilter value={market} onChange={setMarket} />
        <MarketRefresh data={data} refreshing={refreshing} onRefresh={refresh} />
      </div>

      {data && <NoticeList notices={data.notices} />}
      {data && by !== sizeBy && (
        <p className="text-[0.9375rem] text-muted">아직 오늘 거래대금이 없어 시가총액 기준으로 보여드려요.</p>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-line p-5" aria-busy="true">
          <p className="mb-3 text-[0.9375rem] text-muted">코스피·코스닥 시세를 모으고 있어요…</p>
          <SkeletonLines rows={4} />
        </div>
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : data && data.items.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 p-5 text-base text-muted">표시할 종목이 없어요.</p>
      ) : data ? (
        <>
          {isWide ? <Treemap data={data} sizeBy={by} /> : <SectorTiles data={data} sizeBy={by} />}
          <Legend market={market} />
          {error && <p className="text-sm text-muted">새로고침 실패: {error}</p>}
        </>
      ) : null}
    </section>
  );
}
