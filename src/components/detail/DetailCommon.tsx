"use client";

import type { ReactNode } from "react";
import { formatKst } from "@/lib/format/date";
import { RefreshButton } from "@/components/ui/RefreshButton";

/**
 * 종목 상세 탭 전용 조각. 여러 화면이 함께 쓰는 안내 상자·칩·새로고침 버튼은 components/ui 에 있어요.
 */

/** 탭 맨 아래: 기준 시각 + [새로고침] */
export function RefreshRow({
  generatedAt,
  cached,
  refreshing,
  onRefresh,
}: {
  generatedAt: string;
  cached: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted">
        {formatKst(generatedAt)} 기준{cached ? " · 저장된 결과" : ""}
      </p>
      <RefreshButton refreshing={refreshing} onRefresh={onRefresh} busyLabel="새로 불러오는 중" />
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="text-lg font-bold">{children}</h3>
      {aside}
    </div>
  );
}
