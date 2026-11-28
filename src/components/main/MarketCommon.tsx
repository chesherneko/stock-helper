"use client";

import { RefreshCw } from "lucide-react";
import type { HeatmapMarketFilter, HeatmapResponse } from "@/types";
import { formatKst } from "@/lib/client/useStockResource";
import { Segmented } from "@/components/ui/Segmented";

export const MARKET_ITEMS: { value: HeatmapMarketFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "KOSPI", label: "코스피" },
  { value: "KOSDAQ", label: "코스닥" },
];

export function MarketFilter({ value, onChange }: { value: HeatmapMarketFilter; onChange: (v: HeatmapMarketFilter) => void }) {
  return <Segmented label="시장" value={value} onChange={onChange} items={MARKET_ITEMS} />;
}

/** 갱신 시각 + 수동 새로고침 */
export function MarketRefresh({
  data,
  refreshing,
  onRefresh,
}: {
  data: HeatmapResponse | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="ml-auto flex items-center gap-2">
      {data && (
        <span className="text-sm text-muted tabular-nums">
          {formatKst(data.updated_at)} 기준
          {data.stale ? " · 이전 시세" : ""}
        </span>
      )}
      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        className="flex min-h-12 items-center gap-1.5 rounded-xl bg-surface-2 px-4 text-[0.9375rem] font-semibold transition-colors hover:bg-surface-3 disabled:opacity-60"
      >
        <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
        {refreshing ? "불러오는 중" : "새로고침"}
      </button>
    </div>
  );
}
