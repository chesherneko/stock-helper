"use client";

import { marketLabel } from "@/types";

import { useState } from "react";
import { useApp } from "@/components/layout/AppProvider";
import { BarChart3, CandlestickChart, MousePointerClick, Newspaper, Star, X } from "lucide-react";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { InlineQuote } from "@/components/ui/QuoteCell";
import { useQuotes } from "@/lib/client/useQuotes";
import { Tabs, TabPanel } from "@/components/ui/Tabs";
import { IssueTab } from "./IssueTab";
import { FinancialTab } from "./FinancialTab";
import { ChartTab } from "./ChartTab";
import { WatchNotesBar } from "./WatchNotesBar";
import { InvestorChips } from "./InvestorChips";

type DetailTab = "issue" | "financial" | "chart";

export function DetailPanel({ onClose }: { onClose?: () => void }) {
  const { selected, isInWatchlist, addToWatchlist, removeFromWatchlist, pendingCodes, getWatchItem } = useApp();
  const [tab, setTab] = useState<DetailTab>("issue");
  const { quotes, loading: quoteLoading } = useQuotes(selected ? [selected.stock_code] : []);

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
      <div className="flex items-center gap-3.5">
        <StockAvatar name={selected.stock_name} sector={selected.custom_sector} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
            <h2 className="min-w-0 truncate text-2xl font-bold tracking-tight">{selected.stock_name}</h2>
            <InlineQuote quote={quotes[selected.stock_code]} loading={quoteLoading} />
          </div>
          <p className="text-[0.9375rem] text-muted">
            <span className="tabular-nums">{selected.stock_code}</span> ·{" "}
            {marketLabel(selected.market)} · {selected.custom_sector}
          </p>
        </div>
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

      <InvestorChips code={selected.stock_code} />

      {watchItem && <WatchNotesBar key={watchItem.stock_code} item={watchItem} />}

      <Tabs<DetailTab>
        ariaLabel="종목 상세"
        idPrefix="detail"
        value={tab}
        onChange={setTab}
        items={[
          { key: "issue", label: <><Newspaper className={ic} aria-hidden />이슈·뉴스</> },
          { key: "financial", label: <><BarChart3 className={ic} aria-hidden />재무 체크</> },
          { key: "chart", label: <><CandlestickChart className={ic} aria-hidden />차트 분석</> },
        ]}
      />
      <TabPanel idPrefix="detail" tabKey={tab}>
        {tab === "issue" && <IssueTab key={selected.stock_code} stock={selected} />}
        {tab === "financial" && <FinancialTab stock={selected} />}
        {tab === "chart" && <ChartTab key={selected.stock_code} stock={selected} />}
      </TabPanel>
    </div>
  );
}
