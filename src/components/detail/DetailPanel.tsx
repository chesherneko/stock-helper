"use client";

import { marketLabel, type StockOverviewResponse, type StockQuote } from "@/types";

import { useEffect, useState } from "react";
import { useApp } from "@/components/layout/AppProvider";
import { CandlestickChart, ClipboardList, MousePointerClick, Newspaper, Star, X } from "lucide-react";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { InlineQuote } from "@/components/ui/QuoteCell";
import { useQuotes } from "@/lib/client/useQuotes";
import { api } from "@/lib/client/api";
import { useStockResource } from "@/lib/client/useStockResource";
import { Tabs, TabPanel } from "@/components/ui/Tabs";
import { IssueTab } from "./IssueTab";
import { FINANCIALS_CLIENT_CACHE, StockInfoTab, fetchFinancials } from "./stock-info/StockInfoTab";
import { cacheKeyOf, prefetchResource } from "@/lib/client/resourceCache";
import { ChartTab } from "./ChartTab";
import { WatchNotesBar } from "./WatchNotesBar";

type DetailTab = "issue" | "info" | "chart";

const fetchOverview = (code: string, force: boolean, signal: AbortSignal) => api.getOverview(code, force, signal);
/** 시세가 들어 있어 브라우저 보관은 1분만 (지나면 보여 주면서 뒤에서 새로 받음) */
const OVERVIEW_CLIENT_CACHE = { kind: "overview", ttlMs: 60_000 };

/** overview 시세 → 헤더 InlineQuote 모양 */
function toQuote(o: StockOverviewResponse | null, code: string): StockQuote | null {
  if (!o || o.stockCode !== code || !o.quote) return null;
  return { stock_code: code, price: o.quote.price, change_pct: o.quote.changeRate, trading_value: null, source: "naver", as_of: o.fetchedAt };
}

export function DetailPanel({ onClose }: { onClose?: () => void }) {
  const { selected, isInWatchlist, addToWatchlist, removeFromWatchlist, pendingCodes, getWatchItem } = useApp();
  const [tab, setTab] = useState<DetailTab>("issue");
  const { quotes, loading: quoteLoading } = useQuotes(selected ? [selected.stock_code] : []);
  // [종목 정보] overview 는 헤더 시세와 종목 정보 탭이 함께 씀 (서버 3분 캐시)
  const overview = useStockResource<StockOverviewResponse>(selected?.stock_code ?? "", fetchOverview, OVERVIEW_CLIENT_CACHE);
  // 종목을 고르면 [종목 정보] 탭의 재무도 뒤에서 미리 받아 둠 (탭을 열 때 이미 와 있도록)
  const code = selected?.stock_code ?? "";
  useEffect(() => {
    if (!code) return;
    const t = setTimeout(() => {
      prefetchResource(cacheKeyOf(FINANCIALS_CLIENT_CACHE.kind, code), FINANCIALS_CLIENT_CACHE.ttlMs, () =>
        fetchFinancials(code, false, new AbortController().signal),
      );
    }, 300); // 종목을 빠르게 넘겨 볼 때 매번 부르지 않도록 잠깐 기다림
    return () => clearTimeout(t);
  }, [code]);

  if (!selected) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center gap-3 p-8 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-surface-2">
          <MousePointerClick className="size-7 text-muted" aria-hidden />
        </span>
        <p className="text-lg font-semibold">종목을 골라 주세요</p>
        <p className="max-w-xs text-base leading-relaxed text-muted">
          왼쪽 목록에서 종목을 누르거나 위에서 검색하면 여기에 자세한 내용이 나와요.
        </p>
      </div>
    );
  }

  const inList = isInWatchlist(selected.stock_code);
  const pending = pendingCodes.has(selected.stock_code);
  const watchItem = getWatchItem(selected.stock_code);

  const ic = "size-[1.1rem]";

  return (
    <div className="flex h-full flex-col gap-5">
      {/* 좁은 서랍·큰 글씨에서는 버튼 묶음이 다음 줄로 내려가 종목명이 눌리지 않게 함 */}
      <div className="flex flex-wrap items-center gap-3.5">
        <StockAvatar name={selected.stock_name} sector={selected.custom_sector} size="lg" />
        <div className="min-w-[11rem] flex-1">
          <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
            <h2 className="min-w-0 truncate text-2xl font-bold tracking-tight">{selected.stock_name}</h2>
            <InlineQuote
              quote={toQuote(overview.data, selected.stock_code) ?? quotes[selected.stock_code]}
              loading={quoteLoading || overview.loading}
            />
          </div>
          <p className="text-[0.9375rem] text-muted">
            <span className="tabular-nums">{selected.stock_code}</span> ·{" "}
            {marketLabel(selected.market)} · {selected.custom_sector}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
          type="button"
          disabled={pending}
          onClick={() =>
            inList ? void removeFromWatchlist(selected.stock_code) : void addToWatchlist(selected)
          }
          aria-pressed={inList}
          className={`flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[0.9375rem] font-semibold transition-colors disabled:opacity-50 ${
            inList
              ? "bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-200"
              : "bg-primary text-on-primary hover:opacity-90"
          }`}
        >
          <Star className={`size-4 ${inList ? "fill-current" : ""}`} aria-hidden />
          {inList ? "관심 해제" : "관심 담기"}
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="상세 닫기"
            className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-6" aria-hidden />
          </button>
        )}
        </div>
      </div>

      {watchItem && <WatchNotesBar key={watchItem.stock_code} item={watchItem} />}

      <Tabs<DetailTab>
        ariaLabel="종목 상세"
        idPrefix="detail"
        value={tab}
        onChange={setTab}
        items={[
          { key: "issue", label: <><Newspaper className={ic} aria-hidden />뉴스·공시</> },
          { key: "info", label: <><ClipboardList className={ic} aria-hidden />종목 정보</> },
          { key: "chart", label: <><CandlestickChart className={ic} aria-hidden />차트 분석</> },
        ]}
      />
      <TabPanel idPrefix="detail" tabKey={tab}>
        {tab === "issue" && <IssueTab key={selected.stock_code} stock={selected} />}
        {tab === "info" && <StockInfoTab key={selected.stock_code} stock={selected} overview={overview} />}
        {tab === "chart" && <ChartTab key={selected.stock_code} stock={selected} />}
      </TabPanel>
    </div>
  );
}
