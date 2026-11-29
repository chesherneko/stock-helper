"use client";

import { useState } from "react";
import type { PerformancePoint } from "@/types";
import { formatKrwShort } from "@/lib/format/money";

/**
 * 매출(연한 막대) · 영업이익(흑자 빨강 / 적자는 0 기준선 아래 파랑) · 영업이익률(꺾은선) 콤보 차트.
 * 막대는 div, 꺾은선만 SVG(선 굵기 고정). 기간을 누르거나 마우스를 올리면 아래 칸에 정확한 숫자를 보여 줍니다.
 */

function shortLabel(p: PerformancePoint): [string, string] {
  const m = p.period.match(/^(\d{4})Q(\d)$/);
  if (m) return [`${m[2]}분기`, `${m[1]}년`];
  return [`${p.period}년`, ""];
}

function money(v: number | null): string {
  return v === null ? "—" : `${formatKrwShort(v)}원`;
}

export function PerformanceComboChart({ points }: { points: PerformancePoint[] }) {
  const [active, setActive] = useState(points.length - 1);
  const cur = points[Math.min(active, points.length - 1)];

  const values = points.flatMap((p) => [p.revenue ?? 0, p.operatingProfit ?? 0]);
  const maxV = Math.max(0, ...values);
  const minV = Math.min(0, ...values);
  const range = maxV - minV || 1;
  const zeroTop = (maxV / range) * 100;
  const pos = (v: number) =>
    v >= 0 ? { top: `${((maxV - v) / range) * 100}%`, height: `${(v / range) * 100}%` } : { top: `${zeroTop}%`, height: `${(-v / range) * 100}%` };

  const margins = points.map((p) => p.operatingMargin);
  const known = margins.filter((m): m is number => m !== null);
  const mMax = Math.max(...known, 0);
  const mMin = Math.min(...known, 0);
  const mRange = mMax - mMin || 1;
  // 꺾은선은 차트 높이의 10%~90% 안에 그림
  const my = (m: number) => 10 + ((mMax - m) / mRange) * 80;
  const n = points.length;
  const linePts = points
    .map((p, i) => (p.operatingMargin === null ? null : `${((i + 0.5) / n) * 100},${my(p.operatingMargin)}`))
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm bg-ink/20" aria-hidden />
          매출
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm bg-up" aria-hidden />
          <span className="inline-block size-3 rounded-sm bg-down" aria-hidden />
          영업이익 (적자는 아래 파랑)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-amber-500" aria-hidden />
          영업이익률
        </span>
      </div>

      <div className="relative h-44">
        {/* 0 기준선 */}
        <div className="absolute inset-x-0 h-px bg-muted/60" style={{ top: `${zeroTop}%` }} aria-hidden />
        <div className="absolute inset-0 flex">
          {points.map((p, i) => {
            const on = i === active;
            return (
              <button
                key={p.period}
                type="button"
                aria-pressed={on}
                aria-label={`${p.label} 매출 ${money(p.revenue)}, 영업이익 ${money(p.operatingProfit)}, 영업이익률 ${p.operatingMargin ?? "—"}%`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                className={`relative flex-1 rounded-lg ${on ? "bg-surface-2" : ""}`}
              >
                <span className="absolute inset-y-0 left-1/2 flex w-[70%] max-w-20 -translate-x-1/2 gap-1">
                  <span className="relative flex-1">
                    {p.revenue !== null && (
                      <span className="absolute inset-x-0 rounded-t bg-ink/20" style={pos(p.revenue)} />
                    )}
                  </span>
                  <span className="relative flex-1">
                    {p.operatingProfit !== null && (
                      <span
                        className={`absolute inset-x-0 ${p.operatingProfit >= 0 ? "rounded-t bg-up" : "rounded-b bg-down"}`}
                        style={pos(p.operatingProfit)}
                      />
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {/* 영업이익률 꺾은선 (선 굵기 고정) + 점 */}
        {known.length > 0 && (
          <>
            <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <polyline points={linePts} fill="none" stroke="#f59e0b" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
            </svg>
            {points.map((p, i) =>
              p.operatingMargin === null ? null : (
                <span
                  key={`dot${p.period}`}
                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-amber-500 ${i === active ? "size-4" : "size-3"}`}
                  style={{ left: `${((i + 0.5) / n) * 100}%`, top: `${my(p.operatingMargin)}%` }}
                  aria-hidden
                />
              ),
            )}
          </>
        )}
      </div>

      <div className="flex">
        {points.map((p) => {
          const [a, b] = shortLabel(p);
          return (
            <div key={`l${p.period}`} className="flex flex-1 flex-col items-center text-center leading-tight">
              <span className="text-sm font-semibold">{a}</span>
              {b && <span className="text-sm text-muted">{b}</span>}
              <span className={`text-sm font-semibold tabular-nums ${p.operatingMargin !== null && p.operatingMargin < 0 ? "text-down" : "text-amber-600 dark:text-amber-400"}`}>
                {p.operatingMargin === null ? "—" : `${p.operatingMargin.toFixed(1)}%`}
              </span>
            </div>
          );
        })}
      </div>

      {cur && (
        <div aria-live="polite" className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-surface-2 px-4 py-3 text-base">
          <p className="w-full font-bold">{cur.label}</p>
          <p>
            <span className="text-muted">매출 </span>
            <strong className="tabular-nums">{money(cur.revenue)}</strong>
          </p>
          <p>
            <span className="text-muted">영업이익 </span>
            <strong className={`tabular-nums ${cur.operatingProfit !== null && cur.operatingProfit < 0 ? "text-down" : ""}`}>
              {money(cur.operatingProfit)}
            </strong>
          </p>
          <p>
            <span className="text-muted">이익률 </span>
            <strong className="tabular-nums">{cur.operatingMargin === null ? "—" : `${cur.operatingMargin.toFixed(1)}%`}</strong>
          </p>
        </div>
      )}
    </div>
  );
}
