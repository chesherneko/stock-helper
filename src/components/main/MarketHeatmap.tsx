"use client";

import { SECTORS } from "@/types";
import { PhaseNotice } from "@/components/ui/PhaseNotice";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { SampleTag } from "@/components/ui/Badge";

/** 색상 규칙 미리보기용 예시 등락률 (실제 데이터 아님) */
const SAMPLE_RATES = [2.4, -1.3, 0.8, 3.9, 1.6, -0.4, 0, -2.7, 0.3];

function tileBg(rate: number): string {
  if (rate >= 3) return "bg-up text-white";
  if (rate > 0) return "bg-red-100 text-red-900 dark:bg-red-900/50 dark:text-red-100";
  if (rate <= -2) return "bg-down text-white";
  if (rate < 0) return "bg-blue-100 text-blue-900 dark:bg-blue-900/50 dark:text-blue-100";
  return "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100";
}

export function MarketHeatmap() {
  return (
    <section aria-label="시장 히트맵" className="flex flex-col gap-4">
      <PhaseNotice phase={3} title="한국형 시장 히트맵 (트리맵)">
        <p>
          코스피·코스닥 상위 60~100종목을 섹터별로 묶어 크기(거래대금/시가총액)와 색(등락률)으로
          보여드릴 예정입니다. 타일을 누르면 오른쪽에 종목 상세가 열립니다.
        </p>
      </PhaseNotice>

      <div className="flex flex-wrap gap-2" aria-hidden>
        {["거래대금 기준", "시가총액 기준"].map((l, i) => (
          <span key={l} className={`flex min-h-12 items-center rounded-xl border-2 px-3 font-bold ${i === 0 ? "border-accent" : "border-line text-muted"}`}>
            {l}
          </span>
        ))}
        {["전체", "코스피", "코스닥"].map((l, i) => (
          <span key={l} className={`flex min-h-12 items-center rounded-xl border-2 px-3 font-bold ${i === 0 ? "border-accent" : "border-line text-muted"}`}>
            {l}
          </span>
        ))}
      </div>

      <div>
        <p className="mb-2 flex items-center gap-2 text-sm text-muted">
          <SampleTag /> 섹터 타일 색상 미리보기 — 숫자는 실제 시세가 아닙니다
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SECTORS.map((s, i) => {
            const r = SAMPLE_RATES[i] ?? 0;
            return (
              <div
                key={s}
                className={`flex min-h-20 flex-col justify-center rounded-xl p-3 ${tileBg(r)}`}
              >
                <span className="text-lg font-bold">{s}</span>
                <span className="text-base font-bold tabular-nums">
                  {r > 0 ? "▲" : r < 0 ? "▼" : "-"} {Math.abs(r).toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-3 flex flex-wrap gap-4 text-base">
          <span>
            상승 <ChangeRate rate={1.23} />
          </span>
          <span>
            하락 <ChangeRate rate={-1.23} />
          </span>
          <span>
            보합 <ChangeRate rate={0} />
          </span>
        </p>
      </div>
    </section>
  );
}
