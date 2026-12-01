"use client";

import type { ReactNode } from "react";
import type { RadarImpact } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { useStockResource } from "@/lib/client/useStockResource";

/**
 * [공시·테마 레이더] 전용 조각.
 * 칩 줄·빈 목록·안내 문구 같은 공용 조각은 components/ui 에 있어요.
 */

/**
 * 레이더 자료 로더. 종목 대신 key(예: "dart:today")로 useStockResource 를 그대로 씁니다.
 * 탭을 오가도 방금 본 결과를 바로 보여 주고, ttlMs 가 지났으면 보여 주면서 뒤에서 새로 받아요.
 */
export function useRadarData<T>(key: string, load: (force: boolean, signal: AbortSignal) => Promise<T>, ttlMs: number) {
  return useStockResource<T>(key, (_key, force, signal) => load(force, signal), { kind: "radar", ttlMs });
}

const IMPACT: Record<RadarImpact, { tone: BadgeTone; icon: string; label: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "호재" },
  CAUTION: { tone: "danger", icon: "🔴", label: "악재주의" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "중립" },
};

export function ImpactBadge({ impact }: { impact: RadarImpact }) {
  const s = IMPACT[impact];
  return (
    <Badge tone={s.tone} icon={s.icon}>
      {s.label}
    </Badge>
  );
}

/** 기준 시각 + [새로고침] (왼쪽에 날짜 고르기 같은 children) */
export function SyncBar({
  syncedLabel,
  refreshing,
  onRefresh,
  children,
}: {
  syncedLabel: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      <div className="ml-auto flex items-center gap-2">
        {syncedLabel && <span className="text-sm text-muted tabular-nums">{syncedLabel}</span>}
        <RefreshButton refreshing={refreshing} onRefresh={onRefresh} />
      </div>
    </div>
  );
}
