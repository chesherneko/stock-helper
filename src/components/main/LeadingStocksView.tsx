"use client";

import { PhaseNotice } from "@/components/ui/PhaseNotice";

export function LeadingStocksView() {
  return (
    <section aria-label="오늘 돈 몰리는 곳" className="flex flex-col gap-4">
      <PhaseNotice phase={3} title="오늘 돈 몰리는 곳 (거래대금 상위)">
        <p>오늘 거래대금이 가장 많이 몰린 종목을 순서대로 보여드릴 예정입니다.</p>
      </PhaseNotice>
      <div className="overflow-hidden rounded-xl border border-line" aria-hidden>
        <div className="grid grid-cols-[3rem_1fr_6rem_7rem] bg-surface-2 px-3 py-2 text-sm font-bold text-muted">
          <span>순위</span>
          <span>종목</span>
          <span className="text-right">등락률</span>
          <span className="text-right">거래대금</span>
        </div>
        {[1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className="grid min-h-12 grid-cols-[3rem_1fr_6rem_7rem] items-center border-t border-line px-3 text-base text-muted"
          >
            <span className="font-bold">{n}</span>
            <span>—</span>
            <span className="text-right">—</span>
            <span className="text-right">—</span>
          </div>
        ))}
      </div>
    </section>
  );
}
