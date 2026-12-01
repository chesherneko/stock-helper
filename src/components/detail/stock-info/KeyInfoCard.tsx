"use client";

import type { ReactNode } from "react";
import type { CompanyIntro, StockOverviewResponse } from "@/types";
import { formatShares } from "@/lib/format/money";
import { SourceTag } from "@/components/ui/Notice";
import { RangeBar } from "./charts/RangeBar";
import { FlowBars, RevenueDonut } from "./charts/MiniBars";
import { CardSkeleton, Expand, InfoCard, KeyValue, Stat } from "./common";
import { eokText, pct, won } from "@/lib/format/money";
import { dateKo } from "@/lib/format/date";

function ratio(v: number | null, epsNegative: boolean): string {
  if (v === null) return epsNegative ? "적자" : "—";
  return `${v.toFixed(2)}배`;
}

/** 카드 안 작은 구역: 제목(오른쪽에 한 줄 요약) + 내용. 구분선은 InfoCard 가 넣음 */
function Block({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-base font-bold">{title}</p>
        {aside && <p className="text-base font-semibold">{aside}</p>}
      </div>
      {children}
    </div>
  );
}

/**
 * ① 주요 정보: 회사 소개 → 핵심 4칸 → 1년 가격 위치 → 최근 5일 수급.
 * 구역마다 구분선으로 나누고, 덜 중요한 숫자(상장주식수·합계 등)는 [자세히 보기]로 보냄.
 */
export function KeyInfoCard({
  overview,
  loading,
  intro,
  introLoading,
}: {
  overview: StockOverviewResponse | null;
  loading: boolean;
  intro: CompanyIntro | null | undefined;
  introLoading: boolean;
}) {
  if (loading && !overview) return <CardSkeleton id="key" title="주요 정보" rows={4} />;
  const q = overview?.quote ?? null;
  const flow = overview?.investorFlow ?? null;
  const mix = overview?.revenueMix ?? null;
  const mixSum = mix ? mix.items.reduce((s, i) => s + i.pct, 0) : 0;
  const epsNeg = (q?.eps ?? 0) < 0;
  const has52 = q && q.high52w !== null && q.low52w !== null && q.high52w > q.low52w;

  return (
    <InfoCard id="key" title="주요 정보" verdict={q ? null : "시세를 받지 못했어요."}>
      {introLoading && !intro ? (
        <div className="space-y-2" aria-label="회사 소개 불러오는 중">
          <div className="skeleton h-5 w-11/12" />
          <div className="skeleton h-5 w-8/12" />
        </div>
      ) : intro?.lines.length ? (
        <div className="rounded-xl bg-surface-2 px-4 py-3">
          <div className="mb-1 flex items-center gap-2">
            <p className="text-sm font-bold text-muted">이 회사는</p>
            <SourceTag ai={intro.aiGenerated} />
          </div>
          {intro.lines.map((l, i) => (
            <p key={i} className="text-base leading-relaxed">
              {l}
            </p>
          ))}
        </div>
      ) : null}

      {q && (
        <div className="grid grid-cols-2 gap-2">
          <Stat label="시가총액" value={eokText(q.marketCap)} />
          <Stat label="오늘 거래대금" value={eokText(q.tradingValue)} />
          <Stat label="PER" value={ratio(q.per, epsNeg)} tone={q.per === null && epsNeg ? "down" : undefined} />
          <Stat label="PBR" value={ratio(q.pbr, false)} />
        </div>
      )}

      {mix && mix.items.length > 0 && (
        <Block title="매출 구성" aside={mix.asOf ? <span className="text-sm font-normal text-muted">{mix.asOf} 기준 · FnGuide</span> : null}>
          <RevenueDonut items={mix.items} />
          {Math.abs(mixSum - 100) > 1 && (
            <p className="-mt-1 text-sm text-muted">사업 부문끼리 거래한 금액을 빼기 전 비율이라 합이 100%가 아닐 수 있어요.</p>
          )}
        </Block>
      )}

      {q && has52 && (
        <Block
          title="1년 가격 위치"
          aside={q.fromHigh52wPct !== null ? <span className="text-muted">최고가보다 {pct(q.fromHigh52wPct)}</span> : null}
        >
          <RangeBar
            low={q.low52w!}
            high={q.high52w!}
            value={q.price}
            valueLabel={`지금 ${won(q.price)}`}
            lowLabel={`최저 ${won(q.low52w)}`}
            highLabel={`최고 ${won(q.high52w)}`}
            ariaLabel={`1년 최저 ${won(q.low52w)}, 최고 ${won(q.high52w)} 사이에서 지금 ${won(q.price)}, ${q.position52wPct ?? "—"}% 위치`}
          />
        </Block>
      )}

      {flow && flow.days.length > 0 && (
        <Block title={`최근 ${flow.days.length}일 외국인·기관`}>
          <p className="-mt-1 text-base font-semibold">{flow.summaryLine}</p>
          <FlowBars days={flow.days} />
        </Block>
      )}

      {q && (
        <Expand label="자세히 보기">
          <div>
            <KeyValue label="PER 뜻" value={<span className="font-normal">주가 ÷ 1주당 이익</span>} />
            <KeyValue label="PBR 뜻" value={<span className="font-normal">주가 ÷ 1주당 자산</span>} />
            <KeyValue label="EPS (1주당 이익)" value={won(q.eps)} />
            <KeyValue label="상장주식수" value={q.listedShares !== null ? `${q.listedShares.toLocaleString("ko-KR")}주` : "—"} />
            <KeyValue label="외국인 소진율" value={q.foreignExhaustionRate !== null ? `${q.foreignExhaustionRate.toFixed(2)}%` : "—"} />
            <KeyValue label="1년 최고가" value={`${won(q.high52w)}${q.high52wDate ? ` (${dateKo(q.high52wDate)})` : ""}`} />
            <KeyValue label="1년 최저가" value={`${won(q.low52w)}${q.low52wDate ? ` (${dateKo(q.low52wDate)})` : ""}`} />
            {flow && (
              <>
                <KeyValue label={`외국인 ${flow.days.length}일 합계`} value={formatShares(flow.days.reduce((s, d) => s + d.foreignNet, 0))} />
                <KeyValue label={`기관 ${flow.days.length}일 합계`} value={formatShares(flow.days.reduce((s, d) => s + d.institutionNet, 0))} />
              </>
            )}
          </div>
        </Expand>
      )}
    </InfoCard>
  );
}
