"use client";

import { useRef, useState, type PointerEvent } from "react";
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

/** 마우스(또는 손가락)를 따라다니는 말풍선 위치 */
interface Tip {
  i: number;
  x: number;
  y: number;
  w: number;
}

function amountTone(v: number): string {
  return v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted";
}

export function FlowBars({ days }: { days: InvestorFlowDay[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const track = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (r) setTip({ i, x: e.clientX - r.left, y: e.clientY - r.top, w: r.width });
  };
  const max = Math.max(1, ...days.flatMap((d) => [Math.abs(d.foreignNet), Math.abs(d.institutionNet)]));
  const h = (v: number) => `${Math.max(v === 0 ? 0 : 4, (Math.abs(v) / max) * 100)}%`;
  const summary = days
    .map((d) => `${d.date} 외국인 ${formatShares(d.foreignNet)}, 기관 ${formatShares(d.institutionNet)}`)
    .join(" / ");

  const half = (v: number, up: boolean, faded: boolean) => (
    <div className={`flex w-1/2 max-w-5 ${up ? "items-end" : "items-start"}`}>
      {(up ? v > 0 : v < 0) && (
        <div
          className={`w-full ${up ? "rounded-t" : "rounded-b"} ${barTone(v)} ${faded ? "opacity-45" : ""}`}
          style={{ height: h(v) }}
        />
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={boxRef}
        role="img"
        aria-label={`최근 5거래일 수급: ${summary}`}
        className="relative flex flex-col"
        onPointerLeave={() => setTip(null)}
      >
        {/* 날짜별 투명 칸: 올리면 바로 말풍선 (브라우저 기본 title 은 1초쯤 늦게 떠서 쓰지 않음) */}
        <div className="absolute inset-x-0 top-0 z-10 flex h-28 justify-around gap-1">
          {days.map((d, i) => (
            <div
              key={`h${d.date}`}
              className={`flex-1 rounded-md ${tip?.i === i ? "bg-ink/5" : ""}`}
              onPointerMove={track(i)}
              onPointerDown={track(i)}
            />
          ))}
        </div>
        {tip && days[tip.i] && (
          <div
            className="pointer-events-none absolute z-20 whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-pop"
            style={{
              left: tip.x + (tip.x > tip.w - 170 ? -12 : 12),
              top: tip.y + 14,
              transform: tip.x > tip.w - 170 ? "translateX(-100%)" : undefined,
            }}
          >
            <p className="mb-0.5 font-bold tabular-nums">{days[tip.i].date}</p>
            <p className="tabular-nums">
              외국인 <strong className={amountTone(days[tip.i].foreignNet)}>{formatShares(days[tip.i].foreignNet)}</strong>
            </p>
            <p className="tabular-nums">
              기관 <strong className={amountTone(days[tip.i].institutionNet)}>{formatShares(days[tip.i].institutionNet)}</strong>
            </p>
          </div>
        )}
        {/* 위: 순매수 */}
        <div className="flex h-14 items-stretch justify-around gap-1">
          {days.map((d) => (
            <div key={`u${d.date}`} className="flex flex-1 items-stretch justify-center gap-1">
              {half(d.foreignNet, true, false)}
              {half(d.institutionNet, true, true)}
            </div>
          ))}
        </div>
        <div className="h-px bg-line" aria-hidden />
        {/* 아래: 순매도 */}
        <div className="flex h-14 items-stretch justify-around gap-1">
          {days.map((d) => (
            <div key={`d${d.date}`} className="flex flex-1 items-stretch justify-center gap-1">
              {half(d.foreignNet, false, false)}
              {half(d.institutionNet, false, true)}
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

/** 매출구성 색 (상승·하락 빨강·파랑과 헷갈리지 않는 색만) */
const MIX_COLORS = ["#14b8a6", "#f59e0b", "#8b5cf6", "#64748b", "#84cc16", "#ec4899"];

/**
 * 주요제품 매출구성 도넛 + 목록. 발표 비율은 내부거래를 빼기 전이라 합이 100%가 아닐 수 있어
 * 도넛은 합계로 나눠 그리고, 목록에는 발표된 숫자를 그대로 보여 줌. 6개를 넘으면 나머지는 "그 밖"으로 묶음.
 */
export function RevenueDonut({ items }: { items: { name: string; pct: number }[] }) {
  const shown = items.length > 6 ? [...items.slice(0, 5), { name: "그 밖", pct: items.slice(5).reduce((s, i) => s + i.pct, 0) }] : items;
  const total = shown.reduce((s, i) => s + i.pct, 0) || 1;
  const R = 15.9155; // 둘레 100
  let offset = 25; // 12시 방향부터
  const arcs = shown.map((it, i) => {
    const len = (it.pct / total) * 100;
    const arc = { color: MIX_COLORS[i % MIX_COLORS.length], len, offset };
    offset -= len;
    return arc;
  });

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <svg viewBox="0 0 42 42" className="size-28 shrink-0" role="img" aria-label={`매출구성: ${shown.map((i) => `${i.name} ${i.pct.toFixed(1)}%`).join(", ")}`}>
        <circle cx="21" cy="21" r={R} fill="none" stroke="var(--app-surface-3)" strokeWidth="7" />
        {arcs.map((a, i) => (
          <circle
            key={i}
            cx="21"
            cy="21"
            r={R}
            fill="none"
            stroke={a.color}
            strokeWidth="7"
            strokeDasharray={`${Math.max(0, a.len - (arcs.length > 1 ? 0.6 : 0))} ${100 - a.len + (arcs.length > 1 ? 0.6 : 0)}`}
            strokeDashoffset={a.offset}
          />
        ))}
      </svg>
      <ul className="flex min-w-[12rem] flex-1 flex-col">
        {shown.map((it, i) => (
          <li key={it.name} className="flex min-h-10 items-center gap-2 border-b border-line py-1.5 text-base last:border-b-0">
            <span className="inline-block size-3 shrink-0 rounded-full" style={{ background: MIX_COLORS[i % MIX_COLORS.length] }} aria-hidden />
            <span className="min-w-0 flex-1 break-keep">{it.name}</span>
            <span className="font-semibold tabular-nums">{it.pct.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
