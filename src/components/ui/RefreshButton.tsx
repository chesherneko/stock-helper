"use client";

import { RefreshCw } from "lucide-react";

/** [새로고침] 버튼 (공용). 도는 동안은 눌리지 않음 */
export function RefreshButton({
  refreshing,
  onRefresh,
  busyLabel = "불러오는 중",
}: {
  refreshing: boolean;
  onRefresh: () => void;
  busyLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={refreshing}
      className="flex min-h-12 items-center gap-1.5 rounded-xl bg-surface-2 px-4 text-[0.9375rem] font-semibold transition-colors hover:bg-surface-3 disabled:opacity-60"
    >
      <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
      {refreshing ? busyLabel : "새로고침"}
    </button>
  );
}
