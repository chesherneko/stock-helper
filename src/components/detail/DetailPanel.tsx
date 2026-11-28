"use client";

import { useState } from "react";
import { useApp } from "@/components/layout/AppProvider";
import { MarketBadge } from "@/components/ui/Badge";
import { Tabs, TabPanel } from "@/components/ui/Tabs";
import { IssueTab } from "./IssueTab";
import { FinancialTab } from "./FinancialTab";
import { ChartTab } from "./ChartTab";

type DetailTab = "issue" | "financial" | "chart";

export function DetailPanel({ onClose }: { onClose?: () => void }) {
  const { selected, isInWatchlist, addToWatchlist, removeFromWatchlist, pendingCodes } = useApp();
  const [tab, setTab] = useState<DetailTab>("issue");

  if (!selected) {
    return (
      <div className="flex h-full min-h-60 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line p-8 text-center">
        <p className="text-4xl" aria-hidden>
          👈
        </p>
        <p className="text-xl font-bold">종목을 골라 주세요</p>
        <p className="text-base text-muted">
          왼쪽 목록에서 종목을 누르거나 위 검색창에서 찾으면 여기에 자세한 내용이 나옵니다.
        </p>
      </div>
    );
  }

  const inList = isInWatchlist(selected.stock_code);
  const pending = pendingCodes.has(selected.stock_code);

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-2xl font-extrabold">{selected.stock_name}</h2>
          <p className="flex flex-wrap items-center gap-2 text-base text-muted">
            <span className="tabular-nums">{selected.stock_code}</span>
            <MarketBadge market={selected.market} />
            <span>{selected.custom_sector}</span>
          </p>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            inList ? void removeFromWatchlist(selected.stock_code) : void addToWatchlist(selected)
          }
          aria-pressed={inList}
          className={`min-h-12 shrink-0 rounded-xl border-2 px-3 text-base font-bold disabled:opacity-50 ${
            inList
              ? "border-yellow-500 bg-yellow-50 text-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-200"
              : "border-line hover:border-accent"
          }`}
        >
          {inList ? "⭐ 관심 해제" : "☆ 관심 담기"}
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="상세 닫기"
            className="min-h-12 min-w-12 shrink-0 rounded-xl border-2 border-line text-xl font-bold"
          >
            ✕
          </button>
        )}
      </div>

      <Tabs<DetailTab>
        ariaLabel="종목 상세"
        idPrefix="detail"
        value={tab}
        onChange={setTab}
        items={[
          { key: "issue", label: "📰 이슈·뉴스" },
          { key: "financial", label: "📊 재무 체크" },
          { key: "chart", label: "📈 차트 분석" },
        ]}
      />
      <TabPanel idPrefix="detail" tabKey={tab}>
        {tab === "issue" && <IssueTab stock={selected} />}
        {tab === "financial" && <FinancialTab stock={selected} />}
        {tab === "chart" && <ChartTab stock={selected} />}
      </TabPanel>
    </div>
  );
}
