"use client";

import type { DividendHistory, DividendTrend, OverviewDividendFallback } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { DividendBars } from "./charts/MiniBars";
import { CardSkeleton, CollapsedCard, Expand, InfoCard, Stat } from "./common";
import { pct, won } from "@/lib/format/money";

const TREND: Record<DividendTrend, { tone: BadgeTone; icon: string; label: string }> = {
  UP: { tone: "up", icon: "▲", label: "배당 증가" },
  FLAT: { tone: "info", icon: "-", label: "배당 유지" },
  DOWN: { tone: "down", icon: "▼", label: "배당 축소" },
};

const EMPTY_TEXT = "최근 3년 배당 이력이 없는 종목입니다.";

/**
 * ④ 배당: 수익률 · 주당배당금 · 기준월 + 3개년 미니 막대.
 * DART 이력이 없으면(조회 실패) 네이버 배당 요약으로 숫자만 보여 주고, 3년 모두 없으면 1줄로 줄입니다.
 */
export function DividendCard({
  dividend,
  fallback,
  loading,
}: {
  dividend: DividendHistory | null | undefined;
  fallback: OverviewDividendFallback | null;
  loading: boolean;
}) {
  if (loading && !fallback) return <CardSkeleton id="dividend" title="배당" rows={3} />;

  if (!dividend) {
    if (!fallback || !(fallback.dps && fallback.dps > 0)) return <CollapsedCard id="dividend" title="배당" text={EMPTY_TEXT} />;
    return (
      <InfoCard id="dividend" title="배당" verdict="최근 배당 정보예요 (네이버 금융 기준).">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="배당수익률" value={pct(fallback.dividendYield, false)} />
          <Stat label="주당배당금" value={won(fallback.dps)} />
        </div>
      </InfoCard>
    );
  }
  if (!dividend.hasDividend) return <CollapsedCard id="dividend" title="배당" text={EMPTY_TEXT} />;

  const latest = [...dividend.years].reverse().find((y) => (y.dps ?? 0) > 0) ?? dividend.years.at(-1)!;
  const trend = dividend.trend ? TREND[dividend.trend] : null;
  const yieldPct = latest.yieldPct ?? fallback?.dividendYield ?? null;

  return (
    <InfoCard
      id="dividend"
      title="배당"
      verdict={`${latest.year}년 1주당 ${won(latest.dps)} 배당했어요.`}
      aside={
        trend && (
          <Badge tone={trend.tone} icon={trend.icon} className="px-3 py-1 text-base">
            {trend.label}
          </Badge>
        )
      }
    >
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
        <Stat label="배당수익률" value={pct(yieldPct, false)} sub={`${latest.year}년 기준`} />
        <Stat label="주당배당금" value={won(latest.dps)} />
        <Stat label="배당 기준월" value={dividend.baseMonth ? `${dividend.baseMonth}월` : "—"} sub="결산월 기준" />
      </div>
      <DividendBars years={dividend.years} />
      <Expand label="3년 배당 표 보기">
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-base">
            <thead>
              <tr>
                <th scope="col" className="px-3 py-2 text-left text-sm font-semibold text-muted">
                  연도
                </th>
                <th scope="col" className="px-3 py-2 text-right text-sm font-bold">
                  주당배당금
                </th>
                <th scope="col" className="px-3 py-2 text-right text-sm font-bold">
                  시가배당률
                </th>
                <th scope="col" className="px-3 py-2 text-right text-sm font-bold">
                  배당성향
                </th>
              </tr>
            </thead>
            <tbody>
              {[...dividend.years].reverse().map((y) => (
                <tr key={y.year} className="border-t border-line">
                  <th scope="row" className="px-3 py-2 text-left font-semibold text-muted">
                    {y.year}년
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums">{y.dps ? won(y.dps) : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(y.yieldPct, false)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(y.payoutPct, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 pb-2 text-sm text-muted">보통주 기준 · Open DART 사업보고서 · 배당성향 = 순이익 중 배당으로 준 비율</p>
        </div>
      </Expand>
    </InfoCard>
  );
}
