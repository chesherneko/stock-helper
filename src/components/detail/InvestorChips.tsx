"use client";

import { useEffect, useState } from "react";
import type { FlowSummary, InvestorFlowResponse } from "@/types";
import { api } from "@/lib/client/api";
import { formatShares } from "@/lib/format/money";

const TONE: Record<FlowSummary["direction"], string> = {
  BUY: "border-up/60 bg-red-50 text-up dark:bg-red-500/10",
  SELL: "border-down/60 bg-blue-50 text-down dark:bg-blue-500/10",
  FLAT: "border-line bg-surface-2 text-muted",
};
const ICON: Record<FlowSummary["direction"], string> = { BUY: "▲", SELL: "▼", FLAT: "-" };

function Chip({ s }: { s: FlowSummary }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-base font-semibold whitespace-nowrap ${TONE[s.direction]}`}
    >
      <span aria-hidden className="text-xs">
        {ICON[s.direction]}
      </span>
      {s.label}
    </span>
  );
}

/** "2026-11-27" → "11/27" */
function mmdd(date: string): string {
  const [, m, d] = date.split("-");
  return m && d ? `${Number(m)}/${Number(d)}` : date;
}

/**
 * [Phase 7] 종목 상세 상단: 최근 5거래일 외국인·기관 수급 칩 2개.
 * 불러오는 중이거나 받지 못하면 아무것도 그리지 않습니다 (조용히 숨김).
 */
export function InvestorChips({ code }: { code: string }) {
  const [data, setData] = useState<InvestorFlowResponse | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setData(null);
    api
      .getInvestors(code, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setData(res);
      })
      .catch(() => {
        /* 조용히 숨김 */
      });
    return () => ctrl.abort();
  }, [code]);

  if (!data || data.stock_code !== code || !data.foreign || !data.institution || data.days.length === 0) return null;
  const days = data.days.length;
  const latest = data.days[0].date;

  return (
    <section aria-label="최근 외국인·기관 수급" className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.9375rem] font-semibold text-muted">최근 수급</span>
        <Chip s={data.foreign} />
        <Chip s={data.institution} />
      </div>
      <p className="text-sm text-muted tabular-nums">
        {days}거래일 합계 외국인 {formatShares(data.foreign.total)} · 기관 {formatShares(data.institution.total)} ({mmdd(latest)}
        까지, 네이버 금융)
      </p>
    </section>
  );
}
