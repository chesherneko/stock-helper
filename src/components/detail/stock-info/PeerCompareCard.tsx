"use client";

import { ChevronRight } from "lucide-react";
import type { PeerComparison, PeerStockItem } from "@/types";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { CardSkeleton, CollapsedCard, InfoCard } from "./common";
import { eokCompact } from "@/lib/format/money";

function perText(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1)}배`;
}

function RateBar({ rate, max }: { rate: number | null; max: number }) {
  if (rate === null) return <span className="text-base text-muted">—</span>;
  const w = `${Math.min(50, (Math.abs(rate) / max) * 50)}%`;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <ChangeRate rate={rate} className="text-base" />
      <div className="relative h-2.5 rounded-full bg-surface-3" aria-hidden>
        <span className="absolute inset-y-0 left-1/2 w-px bg-muted/70" />
        <span
          className={`absolute inset-y-0 ${rate >= 0 ? "left-1/2 rounded-r-full bg-up" : "right-1/2 rounded-l-full bg-down"}`}
          style={{ width: w }}
        />
      </div>
    </div>
  );
}

/**
 * 넓을 때(카드 안쪽 30rem 이상): 종목 | 등락률 막대 | 시총 | PER 4컬럼 표.
 * 좁은 서랍·큰 글씨: 왼쪽에 종목명과 "시총 · PER", 오른쪽에 등락률 막대 (가로 스크롤 없음).
 */
const GRID =
  "grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-x-3 gap-y-0.5 @[30rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.5rem_3.75rem] @[30rem]:gap-x-2.5";

/** ⑤ 동종 업계 비교: PER 비교 배지 · 5개사 당일 등락률 가로 막대 + 4컬럼 표. 경쟁사 행을 누르면 그 종목으로 바뀜 */
export function PeerCompareCard({
  peers,
  loading,
  onSelect,
}: {
  peers: PeerComparison | null;
  loading: boolean;
  onSelect: (p: PeerStockItem) => void;
}) {
  if (loading) return <CardSkeleton id="peers" title="업계 비교" rows={5} />;
  if (!peers || peers.peers.length < 2) return <CollapsedCard id="peers" title="업계 비교" text="비교할 같은 업종 종목을 찾지 못했어요." />;

  const max = Math.max(1, ...peers.peers.map((p) => Math.abs(p.changeRate ?? 0)));
  const cur = peers.currentPer === null ? "적자 또는 없음" : perText(peers.currentPer);
  const verdict =
    peers.industryPer !== null ? `현재 PER ${cur} · 동일업종 평균 ${perText(peers.industryPer)}` : `현재 PER ${cur}`;

  return (
    <InfoCard id="peers" title="업계 비교" verdict={verdict}>
      <p className="-mt-2 text-sm text-muted">
        {peers.industryName ?? "같은 업종"}
        {peers.source === "sector_fallback" ? " · 앱의 업종 분류로 고른 종목" : " · 네이버 동일업종"} · 다른 종목을 누르면 그 종목으로 바뀌어요
      </p>
      <div className="@container flex flex-col">
        <div className={`${GRID} hidden border-b border-line px-2 pb-1.5 text-sm font-semibold text-muted @[30rem]:grid`}>
          <span>종목</span>
          <span>오늘 등락률</span>
          <span className="text-right">시총</span>
          <span className="text-right">PER</span>
        </div>
        {peers.peers.map((p) => {
          const body = (
            <>
              <span className="flex min-w-0 items-center gap-1">
                <span className={`truncate text-base ${p.isCurrent ? "font-bold" : "font-semibold"}`}>{p.stockName}</span>
                {!p.isCurrent && <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />}
              </span>
              <span className="col-start-2 row-span-2 row-start-1 @[30rem]:col-start-auto @[30rem]:row-span-1 @[30rem]:row-start-auto">
                <RateBar rate={p.changeRate} max={max} />
              </span>
              <span className="flex flex-wrap gap-x-1.5 text-sm text-muted tabular-nums @[30rem]:contents @[30rem]:text-base @[30rem]:text-ink">
                <span className="whitespace-nowrap @[30rem]:text-right">
                  <span className="@[30rem]:hidden">시총 </span>
                  {eokCompact(p.marketCap)}
                </span>
                <span aria-hidden className="@[30rem]:hidden">
                  ·
                </span>
                <span className="whitespace-nowrap @[30rem]:text-right">
                  <span className="@[30rem]:hidden">PER </span>
                  {perText(p.per)}
                </span>
              </span>
            </>
          );
          return p.isCurrent ? (
            <div key={p.stockCode} className={`${GRID} min-h-14 rounded-xl bg-surface-2 px-2 py-2`} aria-current="true">
              {body}
            </div>
          ) : (
            <button
              key={p.stockCode}
              type="button"
              onClick={() => onSelect(p)}
              aria-label={`${p.stockName} 상세로 바꾸기`}
              className={`${GRID} min-h-14 rounded-xl px-2 py-2 text-left hover:bg-surface-2`}
            >
              {body}
            </button>
          );
        })}
      </div>
      {peers.peers.some((p) => !p.isCurrent && p.per === null) && (
        <p className="text-sm text-muted">다른 회사 PER은 비교 목록에 없어 —로 보여요. 그 종목을 누르면 볼 수 있어요.</p>
      )}
    </InfoCard>
  );
}
