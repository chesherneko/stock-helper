"use client";

import type { MarketScope, MarketSnapshotResponse } from "@/types";
import { formatKst } from "@/lib/format/date";
import { Segmented } from "@/components/ui/Segmented";
import { RefreshButton } from "@/components/ui/RefreshButton";

const MARKET_ITEMS: { value: MarketScope; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "KOSPI", label: "코스피" },
  { value: "KOSDAQ", label: "코스닥" },
];

export function MarketFilter({ value, onChange }: { value: MarketScope; onChange: (v: MarketScope) => void }) {
  return <Segmented label="시장" value={value} onChange={onChange} items={MARKET_ITEMS} />;
}

/** 갱신 시각 + 수동 새로고침 */
export function MarketRefresh({
  data,
  refreshing,
  onRefresh,
}: {
  data: MarketSnapshotResponse | null;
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
      <RefreshButton refreshing={refreshing} onRefresh={onRefresh} />
    </div>
  );
}
