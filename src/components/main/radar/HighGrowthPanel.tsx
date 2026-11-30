"use client";

import { useMemo, useState } from "react";
import type { HighGrowthItem, StockQuote } from "@/types";
import { marketLabel } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { useQuotes } from "@/lib/client/useQuotes";
import { formatKrwShort } from "@/lib/format/money";
import { formatKst } from "@/lib/client/useStockResource";
import { QuoteCell } from "@/components/ui/QuoteCell";
import { Segmented } from "@/components/ui/Segmented";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList } from "@/components/detail/DetailCommon";
import { EmptyBox, HintLine, useRadarData } from "./radarCommon";
import { GrowthDisclosures } from "./GrowthDisclosures";

type SortKey = "growth" | "cap";
type GrowthView = "stocks" | "disclosures";
const PAGE = 20;

const signed = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v)}%`;

/** [3년 고성장주] 종목 목록 ↔ 그 회사들의 최근 공시 */
export function HighGrowthPanel() {
  const [view, setView] = useState<GrowthView>("stocks");
  return (
    <div className="flex flex-col gap-3">
      <Segmented<GrowthView>
        label="고성장주 보기 방식"
        value={view}
        onChange={setView}
        items={[
          { value: "stocks", label: "종목 보기" },
          { value: "disclosures", label: "최근 공시 보기" },
        ]}
      />
      {view === "stocks" ? <GrowthStocks /> : <GrowthDisclosures />}
    </div>
  );
}

/** 4년 연속 흑자 + 영업이익 3년 연속 +25% (월 1회 배치 결과) */
function GrowthStocks() {
  const { selectStock, selected, autoRefreshTick } = useApp();
  const [sort, setSort] = useState<SortKey>("growth");
  const [limit, setLimit] = useState(PAGE);
  const { data, error, loading, retry } = useRadarData("growth", (_f, signal) => api.getRadarGrowth(signal), 30 * 60_000);

  const sorted = useMemo(() => {
    const list = [...(data?.items ?? [])];
    if (sort === "cap") list.sort((a, b) => (b.market_cap ?? -1) - (a.market_cap ?? -1));
    else list.sort((a, b) => b.cagr_pct - a.cagr_pct);
    return list;
  }, [data, sort]);
  const shown = sorted.slice(0, limit);
  const { quotes, loading: quotesLoading } = useQuotes(
    shown.map((i) => i.stock.stock_code),
    autoRefreshTick,
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<SortKey>
          label="정렬"
          value={sort}
          onChange={(v) => {
            setSort(v);
            setLimit(PAGE);
          }}
          items={[
            { value: "growth", label: "영업이익 성장률순" },
            { value: "cap", label: "시가총액순" },
          ]}
        />
        {data?.base_year && (
          <span className="ml-auto rounded-full border border-line bg-surface-2 px-3 py-1 text-sm font-semibold">
            {data.base_year}년 결산 기준
          </span>
        )}
      </div>
      <HintLine>
        4년 내내 흑자를 내면서 영업이익이 3년 연속 25% 넘게 늘어난 회사예요. 지난 실적이라 앞으로도 그렇다는 뜻은 아니에요.
        {data?.updated_at ? ` (${formatKst(data.updated_at)} 갱신)` : ""}
      </HintLine>
      {data && <NoticeList notices={data.notices} />}

      {loading && !data ? (
        <div className="rounded-2xl border border-line p-5" aria-busy="true">
          <SkeletonLines rows={5} />
        </div>
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : shown.length === 0 ? (
        <EmptyBox>조건을 모두 채운 회사가 아직 없어요.</EmptyBox>
      ) : (
        <>
          <p className="text-sm text-muted">모두 {sorted.length}곳</p>
          <ul className="flex flex-col gap-3">
            {shown.map((it) => (
              <GrowthCard
                key={it.stock.stock_code}
                item={it}
                quote={quotes[it.stock.stock_code]}
                quotesLoading={quotesLoading}
                selected={selected?.stock_code === it.stock.stock_code}
                onSelect={() => selectStock(it.stock)}
              />
            ))}
          </ul>
          {sorted.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE)}
              className="min-h-12 rounded-xl bg-surface-2 px-4 text-base font-semibold transition-colors hover:bg-surface-3"
            >
              더 보기 ({sorted.length - limit}곳 남음)
            </button>
          )}
        </>
      )}
    </div>
  );
}

function GrowthCard({
  item,
  quote,
  quotesLoading,
  selected,
  onSelect,
}: {
  item: HighGrowthItem;
  quote: StockQuote | null | undefined;
  quotesLoading: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const max = Math.max(...item.op_profits.map((p) => p.amount), 1);
  const trail = item.growth_rates
    .map((r, i) => `${item.op_profits[i + 1]?.year ?? ""} ${signed(r)}`)
    .join(" → ");
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={`flex w-full flex-col gap-3 rounded-2xl border p-4 text-left transition-colors ${
          selected ? "border-primary/50 bg-surface-2" : "border-line hover:bg-surface-2/70"
        }`}
      >
        <span className="flex items-center gap-3">
          <StockAvatar name={item.stock.stock_name} sector={item.stock.custom_sector} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-bold">{item.stock.stock_name}</span>
            <span className="block truncate text-sm text-muted">
              {marketLabel(item.stock.market)} · {item.stock.custom_sector}
              {item.market_cap ? ` · 시총 ${formatKrwShort(item.market_cap)}` : ""}
            </span>
          </span>
          <QuoteCell quote={quote} loading={quotesLoading} />
        </span>

        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-up/50 bg-red-50 px-3 py-1 text-base font-bold text-up dark:bg-red-500/10">
            3년 연평균 {signed(item.cagr_pct)}
          </span>
          <span className="text-[0.9375rem] text-muted tabular-nums break-keep">{trail}</span>
        </span>

        {/* 4개년 영업이익 미니 막대 */}
        <span className="grid grid-cols-4 items-end gap-2" aria-label={`영업이익 ${item.op_profits.map((p) => `${p.year}년 ${formatKrwShort(p.amount)}`).join(", ")}`}>
          {item.op_profits.map((p, i) => (
            <span key={p.year} className="flex flex-col items-center gap-1" aria-hidden>
              <span className="text-xs font-semibold tabular-nums text-muted">{formatKrwShort(p.amount)}</span>
              <span className="flex h-14 w-full items-end justify-center">
                <span
                  className={`w-full max-w-10 rounded-t-md ${i === item.op_profits.length - 1 ? "bg-up" : "bg-up/40"}`}
                  style={{ height: `${Math.max(8, Math.round((p.amount / max) * 100))}%` }}
                />
              </span>
              <span className="text-xs text-muted tabular-nums">{p.year}</span>
            </span>
          ))}
        </span>
        <span className="text-xs text-muted">영업이익 · {item.fs_div === "CFS" ? "연결" : "개별"} 재무제표</span>
      </button>
    </li>
  );
}
