"use client";

import { useState } from "react";
import type { HeatmapMarketFilter } from "@/types";
import { marketLabel } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { useHeatmap } from "@/lib/client/useHeatmap";
import { formatKrwShort } from "@/lib/format/money";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList } from "@/components/detail/DetailCommon";
import { MarketFilter, MarketRefresh } from "./MarketCommon";

/** [오늘 돈 몰리는 곳] — /api/heatmap 의 거래대금 상위 정렬 리스트 */
export function LeadingStocksView() {
  const { selectStock, selected, autoRefreshTick } = useApp();
  const [market, setMarket] = useState<HeatmapMarketFilter>("ALL");
  const { data, error, loading, refreshing, refresh, retry } = useHeatmap(market, autoRefreshTick);
  const list = data?.top_trading ?? [];

  return (
    <section aria-label="오늘 돈 몰리는 곳" className="flex flex-col gap-3 px-2">
      <div className="flex flex-wrap items-center gap-2">
        <MarketFilter value={market} onChange={setMarket} />
        <MarketRefresh data={data} refreshing={refreshing} onRefresh={refresh} />
      </div>
      {data && <NoticeList notices={data.notices} />}

      {loading && !data ? (
        <div className="rounded-2xl border border-line p-5" aria-busy="true">
          <p className="mb-3 text-[0.9375rem] text-muted">오늘 거래대금 순위를 모으고 있어요…</p>
          <SkeletonLines rows={5} />
        </div>
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : list.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 p-5 text-base text-muted">표시할 종목이 없어요.</p>
      ) : (
        <ol className="overflow-hidden rounded-2xl border border-line">
          <li
            aria-hidden
            className="grid grid-cols-[2rem_1fr_auto] gap-3 bg-surface-2 px-4 py-2.5 text-sm font-semibold text-muted sm:grid-cols-[2rem_1fr_7rem_6.5rem]"
          >
            <span>순위</span>
            <span>종목</span>
            <span className="text-right">현재가·등락률</span>
            <span className="hidden text-right sm:block">거래대금</span>
          </li>
          {list.map((i, idx) => {
            const isSel = selected?.stock_code === i.stock_code;
            return (
              <li key={i.stock_code} className="border-t border-line">
                <button
                  type="button"
                  aria-current={isSel ? "true" : undefined}
                  onClick={() =>
                    selectStock({
                      stock_code: i.stock_code,
                      stock_name: i.stock_name,
                      market: i.market,
                      custom_sector: i.custom_sector,
                    })
                  }
                  className={`grid min-h-16 w-full grid-cols-[2rem_1fr_auto] items-center gap-3 px-4 py-2 text-left transition-colors sm:grid-cols-[2rem_1fr_7rem_6.5rem] ${
                    isSel ? "bg-surface-2" : "hover:bg-surface-2/70"
                  }`}
                >
                  <span className="font-bold text-muted tabular-nums">{idx + 1}</span>
                  <span className="flex min-w-0 items-center gap-3">
                    <StockAvatar name={i.stock_name} sector={i.custom_sector} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-[1.0625rem] font-semibold">{i.stock_name}</span>
                      <span className="block truncate text-sm text-muted">
                        {marketLabel(i.market)} · {i.custom_sector}
                        <span className="sm:hidden"> · {formatKrwShort(i.trading_value)}</span>
                      </span>
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-base font-semibold tabular-nums">{i.price.toLocaleString("ko-KR")}원</span>
                    <ChangeRate rate={i.change_pct} className="text-sm" />
                  </span>
                  <span className="hidden text-right text-base font-semibold tabular-nums sm:block">
                    {formatKrwShort(i.trading_value)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {data && error && <p className="text-sm text-muted">새로고침 실패: {error}</p>}
    </section>
  );
}
