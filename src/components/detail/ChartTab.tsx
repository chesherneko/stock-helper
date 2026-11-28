import type { StockSearchItem } from "@/types";
import { CHART_PRESETS } from "@/types";
import { PhaseNotice } from "@/components/ui/PhaseNotice";

export function ChartTab({ stock }: { stock: StockSearchItem }) {
  return (
    <div className="flex flex-col gap-4">
      <PhaseNotice phase={3} title={`${stock.stock_name} 차트 자동 분석`}>
        <p>최근 6개월 일봉 차트에 아래 분석 중 하나를 골라 자동으로 그려드릴 예정입니다.</p>
      </PhaseNotice>
      <div className="flex gap-2">
        <label htmlFor="chart-preset" className="sr-only">
          분석 종류
        </label>
        <select
          id="chart-preset"
          disabled
          className="min-h-12 flex-1 rounded-xl border-2 border-line bg-surface-2 px-3 text-base"
          defaultValue="ma"
        >
          {CHART_PRESETS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <button type="button" disabled className="min-h-12 rounded-xl border-2 border-line px-4 font-bold text-muted">
          초기화
        </button>
      </div>
      <div className="flex aspect-[16/10] items-center justify-center rounded-xl border-2 border-dashed border-line text-base text-muted">
        📉 차트 영역 (양봉 빨강 · 음봉 파랑)
      </div>
    </div>
  );
}
