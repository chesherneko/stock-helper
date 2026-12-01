"use client";

import type { AnalystConsensus } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { RangeBar } from "./charts/RangeBar";
import { CardSkeleton, CollapsedCard, Expand, InfoCard } from "./common";
import { won } from "@/lib/format/money";
import { dateShort } from "@/lib/format/date";

const OPINIONS = ["매도", "비중축소", "중립", "매수", "강력매수"] as const;

/** 5단계 투자의견 바: 점수 1.0~5.0 위치에 표시 */
function OpinionScale({ score, label }: { score: number; label: string | null }) {
  const at = Math.min(100, Math.max(0, ((score - 1) / 4) * 100));
  const idx = Math.min(4, Math.max(0, Math.round(score) - 1));
  return (
    <div role="img" aria-label={`투자의견 점수 5점 중 ${score.toFixed(2)}점 (${label ?? OPINIONS[idx]})`} className="flex flex-col gap-1.5">
      <div className="relative">
        <div className="grid grid-cols-5 gap-1">
          {OPINIONS.map((o, i) => (
            <div key={o} className={`h-3 rounded ${i === idx ? "bg-ink" : "bg-surface-3"}`} />
          ))}
        </div>
        <span
          className="absolute -top-1.5 size-6 -translate-x-1/2 rounded-full border-[3px] border-surface bg-amber-500 shadow-card"
          style={{ left: `${at}%` }}
          aria-hidden
        />
      </div>
      <div className="grid grid-cols-5 gap-1 text-center text-sm leading-tight">
        {OPINIONS.map((o, i) => (
          <span key={o} className={i === idx ? "font-bold" : "text-muted"}>
            {o}
          </span>
        ))}
      </div>
    </div>
  );
}

/** ⑥ 애널리스트: 투자의견 · 참여 수 · 목표가 괴리율 + 5단계 바 + 목표가 범위 바 + 최근 리포트. 없으면 1줄 */
export function AnalystCard({ analyst, price, loading }: { analyst: AnalystConsensus | null; price: number | null; loading: boolean }) {
  if (loading) return <CardSkeleton id="analyst" title="애널리스트" rows={4} />;
  const hasConsensus = !!analyst && (analyst.opinionScore !== null || analyst.targetPriceAvg !== null);
  if (!analyst || (!hasConsensus && analyst.reports.length === 0)) {
    return <CollapsedCard id="analyst" title="애널리스트" text="최근 증권사 리포트(목표주가)가 없습니다." />;
  }

  const up = analyst.upsidePct;
  const avg = analyst.targetPriceAvg;
  const lo = analyst.targetPriceLow;
  const hi = analyst.targetPriceHigh;
  const outside = price !== null && lo !== null && hi !== null ? (price < lo ? "low" : price > hi ? "high" : null) : null;

  return (
    <InfoCard
      id="analyst"
      title="애널리스트"
      verdict={
        <div className="flex flex-wrap items-center gap-2">
          {analyst.opinionLabel && <span className="text-lg font-bold">{analyst.opinionLabel}</span>}
          {analyst.analystCount > 0 && <span className="text-base text-muted">증권사 {analyst.analystCount}곳</span>}
          {up !== null &&
            (up >= 0 ? (
              <Badge tone="up" icon="▲" className="px-3 py-1 text-base">
                +{up.toFixed(1)}% 상승 여력
              </Badge>
            ) : (
              <Badge tone="down" icon="▼" className="px-3 py-1 text-base">
                목표가 초과 {up.toFixed(1)}%
              </Badge>
            ))}
        </div>
      }
    >
      {analyst.opinionScore !== null && <OpinionScale score={analyst.opinionScore} label={analyst.opinionLabel} />}

      {avg !== null && (
        <div className="flex flex-col gap-1">
          <p className="text-base font-semibold">
            평균 목표주가 <strong className="tabular-nums">{won(avg)}</strong>
            {price !== null && <span className="font-normal text-muted"> · 지금 {won(price)}</span>}
          </p>
          {price !== null && lo !== null && hi !== null && hi > lo && (
            <RangeBar
              low={lo}
              high={hi}
              value={price}
              valueLabel={outside === "low" ? `◀ 지금 ${won(price)} (범위 아래)` : outside === "high" ? `지금 ${won(price)} (범위 위) ▶` : `지금 ${won(price)}`}
              lowLabel={`최저 ${won(lo)}`}
              highLabel={`최고 ${won(hi)}`}
              marks={[{ value: avg, label: `평균 ${won(avg)}` }]}
              ariaLabel={`목표주가 최저 ${won(lo)}, 평균 ${won(avg)}, 최고 ${won(hi)}. 지금 가격 ${won(price)}`}
            />
          )}
        </div>
      )}

      {analyst.reports.length > 0 && (
        <Expand label={`최근 리포트 ${analyst.reports.length}건 보기`}>
          <ul className="flex flex-col">
            {analyst.reports.map((r, i) => (
              <li
                key={`${r.broker}-${r.date}-${i}`}
                className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-b border-line py-2 text-base last:border-b-0"
              >
                <span className="font-semibold">{r.broker}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  <strong>{won(r.targetPrice)}</strong>
                  {r.opinion && <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-sm font-semibold">{r.opinion}</span>}
                  <span className="text-sm text-muted">{dateShort(r.date)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">증권사 의견은 참고용이에요. 목표주가는 해당 증권사의 전망치예요.</p>
        </Expand>
      )}
    </InfoCard>
  );
}
