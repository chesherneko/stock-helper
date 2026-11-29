"use client";

import type { DividendYear, InvestorFlowDay } from "@/types";
import { formatShares } from "@/lib/format/money";

/**
 * 공용 미니 막대 3종 (Tailwind div 막대 — 라이브러리 없음, 다크모드·큰 글씨 모드 그대로 따라감)
 *  - FlowBars: 최근 5거래일 외국인·기관 순매수(빨강 위) / 순매도(파랑 아래)
 *  - DividendBars: 최근 3개년 주당배당금
 *  - StackBar: 자산 = 자본 + 부채 100% 막대
 */

function barTone(v: number): string {
  return v > 0 ? "bg-up" : v < 0 ? "bg-down" : "bg-flat";
}

export function FlowBars({ days }: { days: InvestorFlowDay[] }) {
  const max = Math.max(1, ...days.flatMap((d) => [Math.abs(d.foreignNet), Math.abs(d.institutionNet)]));
  const h = (v: number) => `${Math.max(v === 0 ? 0 : 4, (Math.abs(v) / max) * 100)}%`;
  const summary = days
    .map((d) => `${d.date} 외국인 ${formatShares(d.foreignNet)}, 기관 ${formatShares(d.institutionNet)}`)
    .join(" / ");

  const half = (v: number, who: string, up: boolean, faded: boolean) => (
    <div className={`flex w-1/2 max-w-5 ${up ? "items-end" : "items-start"}`}>
      {(up ? v > 0 : v < 0) && (
        <div
          title={`${who} ${formatShares(v)}`}
          className={`w-full ${up ? "rounded-t" : "rounded-b"} ${barTone(v)} ${faded ? "opacity-45" : ""}`}
          style={{ height: h(v) }}
        />
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div role="img" aria-label={`최근 5거래일 수급: ${summary}`} className="flex flex-col">
        {/* 위: 순매수 */}
        <div className="flex h-14 items-stretch justify-around gap-1">
          {days.map((d) => (
            <div key={`u${d.date}`} className="flex flex-1 items-stretch justify-center gap-1">
              {half(d.foreignNet, "외국인", true, false)}
              {half(d.institutionNet, "기관", true, true)}
            </div>
          ))}
        </div>
        <div className="h-px bg-line" aria-hidden />
        {/* 아래: 순매도 */}
        <div className="flex h-14 items-stretch justify-around gap-1">
          {days.map((d) => (
            <div key={`d${d.date}`} className="flex flex-1 items-stretch justify-center gap-1">
              {half(d.foreignNet, "외국인", false, false)}
              {half(d.institutionNet, "기관", false, true)}
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-around gap-1">
          {days.map((d) => (
            <span key={`l${d.date}`} className="flex-1 text-center text-sm text-muted tabular-nums">
              {d.date}
            </span>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted">
        날짜마다 왼쪽 진한 막대 = 외국인, 오른쪽 연한 막대 = 기관 · 위 빨강은 순매수, 아래 파랑은 순매도
      </p>
    </div>
  );
}

export function DividendBars({ years }: { years: DividendYear[] }) {
  const max = Math.max(1, ...years.map((y) => y.dps ?? 0));
  return (
    <div
      role="img"
      aria-label={`연도별 주당배당금: ${years.map((y) => `${y.year}년 ${y.dps ? `${y.dps.toLocaleString("ko-KR")}원` : "없음"}`).join(", ")}`}
      className="flex items-end justify-around gap-3"
    >
      {years.map((y) => {
        const v = y.dps ?? 0;
        return (
          <div key={y.year} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="text-base font-bold tabular-nums">{v > 0 ? `${v.toLocaleString("ko-KR")}원` : "없음"}</span>
            <div className="flex h-20 w-full max-w-16 items-end">
              <div
                className={`w-full rounded-t-lg ${v > 0 ? "bg-ink/60" : "bg-surface-3"}`}
                style={{ height: `${v > 0 ? Math.max(6, (v / max) * 100) : 4}%` }}
              />
            </div>
            <span className="text-sm text-muted tabular-nums">{y.year}년</span>
          </div>
        );
      })}
    </div>
  );
}

export function StackBar({
  equityPct,
  liabilityPct,
  impaired,
}: {
  equityPct: number;
  liabilityPct: number;
  impaired: boolean;
}) {
  const eq = impaired ? 0 : Math.min(100, Math.max(0, equityPct));
  const label = impaired
    ? `자본잠식: 부채가 자산의 ${liabilityPct.toFixed(1)}%로 자산보다 많아요`
    : `자산 중 자본 ${equityPct.toFixed(1)}%, 부채 ${liabilityPct.toFixed(1)}%`;
  return (
    <div className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={label}
        className={`flex h-8 overflow-hidden rounded-lg ${impaired ? "ring-2 ring-up" : ""}`}
      >
        {eq > 0 && (
          <div className="flex items-center justify-start bg-ink/75 px-2 text-sm font-bold text-surface" style={{ width: `${eq}%` }}>
            {eq >= 18 ? "자본" : ""}
          </div>
        )}
        <div className="flex flex-1 items-center justify-end bg-amber-400/80 px-2 text-sm font-bold text-amber-950">
          {100 - eq >= 18 || impaired ? "부채" : ""}
        </div>
      </div>
      <div className="flex justify-between gap-3 text-base tabular-nums">
        <span>
          <span className="mr-1.5 inline-block size-3 rounded-sm bg-ink/75 align-middle" aria-hidden />
          자본 <strong>{equityPct.toFixed(1)}%</strong>
        </span>
        <span>
          <span className="mr-1.5 inline-block size-3 rounded-sm bg-amber-400/80 align-middle" aria-hidden />
          부채 <strong>{liabilityPct.toFixed(1)}%</strong>
        </span>
      </div>
      {impaired && (
        <p className="rounded-xl border border-up/60 bg-red-50 px-3 py-2 text-base font-semibold text-up dark:bg-red-500/10">
          ⚠ 자본잠식: 빚이 회사 전체 자산보다 많아요. 상장 유지에 주의가 필요해요.
        </p>
      )}
    </div>
  );
}
