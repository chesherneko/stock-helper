"use client";

import { useState } from "react";
import type { PerformancePoint, PerformanceSeries } from "@/types";
import { Segmented } from "@/components/ui/Segmented";
import { PerformanceComboChart } from "./charts/PerformanceComboChart";
import { CardSkeleton, CollapsedCard, Expand, InfoCard } from "./common";
import { krw, pct } from "@/lib/format/money";

type Mode = "quarter" | "annual";

function cellTone(v: number | null): string {
  return v !== null && v < 0 ? "text-down" : "";
}

function IncomeTable({ points, mode }: { points: PerformancePoint[]; mode: Mode }) {
  const rows: { label: string; get: (p: PerformancePoint) => number | null; fmt: (v: number | null) => string }[] = [
    { label: "매출액", get: (p) => p.revenue, fmt: krw },
    { label: "영업이익", get: (p) => p.operatingProfit, fmt: krw },
    { label: "당기순이익", get: (p) => p.netIncome, fmt: krw },
    { label: "영업이익률", get: (p) => p.operatingMargin, fmt: (v) => pct(v, false) },
    { label: mode === "quarter" ? "매출 (전년 동기 대비)" : "매출 (전년 대비)", get: (p) => p.yoyRevenuePct, fmt: (v) => pct(v) },
    { label: mode === "quarter" ? "영업이익 (전년 동기 대비)" : "영업이익 (전년 대비)", get: (p) => p.yoyOpPct, fmt: (v) => pct(v) },
    ...(mode === "quarter"
      ? [
          { label: "매출 (직전 분기 대비)", get: (p: PerformancePoint) => p.qoqRevenuePct, fmt: (v: number | null) => pct(v) },
          { label: "영업이익 (직전 분기 대비)", get: (p: PerformancePoint) => p.qoqOpPct, fmt: (v: number | null) => pct(v) },
        ]
      : []),
  ];
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[420px] text-base">
        <caption className="px-3 pt-2 text-left text-sm text-muted">
          {mode === "quarter" ? "분기는 3개월 금액 · " : ""}파란색은 적자·감소 · 흑자↔적자로 바뀐 칸은 비율 대신 —
        </caption>
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2 text-left text-sm font-semibold text-muted">
              항목
            </th>
            {points.map((p) => (
              <th key={p.period} scope="col" className="whitespace-nowrap px-3 py-2 text-right text-sm font-bold">
                {p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-line">
              <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-semibold text-muted">
                {r.label}
              </th>
              {points.map((p) => {
                const v = r.get(p);
                return (
                  <td key={p.period} className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${cellTone(v)}`}>
                    {r.fmt(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** ② 실적: 1줄 판정 · 분기/연간 토글 · 매출·영업이익·이익률 콤보 차트 · 손익 표 */
export function PerformanceCard({ series, loading }: { series: PerformanceSeries | null | undefined; loading: boolean }) {
  const [mode, setMode] = useState<Mode>("quarter");
  if (loading) return <CardSkeleton id="performance" title="실적" rows={4} />;
  if (!series || (series.quarterly.length === 0 && series.annual.length === 0)) {
    return <CollapsedCard id="performance" title="실적" text="실적 숫자를 찾지 못했어요." />;
  }
  const effective: Mode = mode === "quarter" && series.quarterly.length === 0 ? "annual" : mode;
  const points = effective === "quarter" ? series.quarterly : series.annual;

  return (
    <InfoCard
      id="performance"
      title="실적"
      verdict={series.summaryLine}
      aside={
        <Segmented<Mode>
          label="실적 기간"
          value={effective}
          onChange={setMode}
          items={[
            { value: "quarter", label: "분기" },
            { value: "annual", label: "연간" },
          ]}
        />
      }
    >
      <PerformanceComboChart key={effective} points={points} />
      <Expand label="손익 숫자 표 보기">
        <IncomeTable points={points} mode={effective} />
      </Expand>
    </InfoCard>
  );
}
