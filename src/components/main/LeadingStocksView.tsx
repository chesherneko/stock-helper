"use client";

import { PhaseNotice } from "@/components/ui/PhaseNotice";

export function LeadingStocksView() {
  return (
    <section aria-label="오늘 돈 몰리는 곳" className="flex flex-col gap-4 px-2">
      <div className="overflow-hidden rounded-2xl border border-line" aria-hidden>
        <div className="grid grid-cols-[2.5rem_1fr_5.5rem_6.5rem] bg-surface-2 px-4 py-2.5 text-sm font-semibold text-muted">
          <span>순위</span>
          <span>종목</span>
          <span className="text-right">등락률</span>
          <span className="text-right">거래대금</span>
        </div>
        {[1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className="grid min-h-14 grid-cols-[2.5rem_1fr_5.5rem_6.5rem] items-center border-t border-line px-4"
          >
            <span className="font-semibold text-muted tabular-nums">{n}</span>
            <div className="flex items-center gap-3">
              <div className="skeleton size-8 rounded-xl" />
              <div className="skeleton h-4 w-28" />
            </div>
            <div className="skeleton ml-auto h-4 w-12" />
            <div className="skeleton ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
      <PhaseNotice phase={3} title="오늘 돈 몰리는 곳">
        <p>오늘 거래대금이 가장 많이 몰린 종목을 순서대로 보여드려요.</p>
      </PhaseNotice>
    </section>
  );
}
