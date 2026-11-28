"use client";

import { SECTORS } from "@/types";
import { PhaseNotice } from "@/components/ui/PhaseNotice";
import { SampleTag } from "@/components/ui/Badge";

/** 색상 규칙 미리보기용 예시 등락률 (실제 데이터 아님) */
const SAMPLE_RATES = [2.4, -1.3, 0.8, 3.9, 1.6, -0.4, 0, -2.7, 0.3];
const SAMPLE_SPAN = ["col-span-2 row-span-2", "", "", "col-span-2", "col-span-2", "col-span-2", "", "", "col-span-2"];

/** 국내 표준 발산형: 진한 파랑 → 회색 → 진한 빨강 (±5% 포화) */
function tileColor(rate: number): string {
  const t = Math.max(-1, Math.min(1, rate / 5));
  if (t === 0) return "rgb(107 114 128)";
  const [r, g, b] = t > 0 ? [229, 57, 53] : [30, 136, 229];
  const a = 0.35 + Math.abs(t) * 0.65;
  return `rgb(${r} ${g} ${b} / ${a})`;
}

function Segmented({ items }: { items: string[] }) {
  return (
    <div className="flex rounded-xl bg-surface-2 p-1" aria-hidden>
      {items.map((l, i) => (
        <span
          key={l}
          className={`flex min-h-10 items-center rounded-lg px-3 text-[0.9375rem] font-semibold ${
            i === 0 ? "bg-surface text-ink shadow-card dark:bg-surface-3" : "text-muted"
          }`}
        >
          {l}
        </span>
      ))}
    </div>
  );
}

export function MarketHeatmap() {
  return (
    <section aria-label="시장 히트맵" className="flex flex-col gap-4 px-2">
      <div className="flex flex-wrap gap-2 opacity-60">
        <Segmented items={["거래대금", "시가총액"]} />
        <Segmented items={["전체", "코스피", "코스닥"]} />
      </div>

      <div className="relative">
        <div className="grid grid-flow-dense auto-rows-[4.5rem] grid-cols-4 gap-1.5 opacity-90">
          {SECTORS.map((s, i) => {
            const r = SAMPLE_RATES[i] ?? 0;
            return (
              <div
                key={s}
                className={`flex flex-col justify-end rounded-xl p-2.5 text-white ${SAMPLE_SPAN[i]}`}
                style={{ background: tileColor(r) }}
              >
                <span className="truncate text-[0.9375rem] font-semibold">{s}</span>
                <span className="text-sm font-semibold tabular-nums opacity-95">
                  {r > 0 ? "▲" : r < 0 ? "▼" : "-"} {Math.abs(r).toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
        <span className="absolute right-2 top-2">
          <SampleTag />
        </span>
      </div>
      <p className="-mt-1 text-sm text-muted">위 타일은 색상 규칙 미리보기이며 실제 시세가 아닙니다.</p>

      <PhaseNotice phase={3} title="한국형 시장 히트맵">
        <p>
          코스피·코스닥 상위 종목을 섹터별로 묶어 크기(거래대금·시가총액)와 색(등락률)으로 보여드려요.
          타일을 누르면 오른쪽에 종목 상세가 열립니다.
        </p>
      </PhaseNotice>
    </section>
  );
}
