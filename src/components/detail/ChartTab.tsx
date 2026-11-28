import { ChevronDown } from "lucide-react";
import type { StockSearchItem } from "@/types";
import { CHART_PRESETS } from "@/types";
import { PhaseNotice } from "@/components/ui/PhaseNotice";

/** 미리보기용 캔들 모양 (실제 데이터 아님) */
const CANDLES = [
  [40, 60, 45, 55], [55, 70, 52, 66], [66, 72, 58, 60], [60, 64, 48, 50], [50, 58, 44, 56],
  [56, 75, 54, 72], [72, 80, 68, 70], [70, 74, 60, 62], [62, 68, 55, 66], [66, 84, 64, 82],
  [82, 88, 74, 76], [76, 80, 66, 68], [68, 78, 66, 77], [77, 90, 75, 88], [88, 92, 80, 82],
];

export function ChartTab({ stock }: { stock: StockSearchItem }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-2 opacity-60">
        <label htmlFor="chart-preset" className="sr-only">
          분석 종류
        </label>
        <div className="relative flex-1">
          <select
            id="chart-preset"
            disabled
            className="min-h-12 w-full appearance-none rounded-xl bg-surface-2 px-4 pr-10 text-base font-semibold"
            defaultValue="ma"
          >
            {CHART_PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        </div>
        <button type="button" disabled className="min-h-12 rounded-xl bg-surface-2 px-4 font-semibold">
          초기화
        </button>
      </div>

      <div className="rounded-2xl border border-line p-4" aria-hidden>
        <svg viewBox="0 0 300 110" className="h-40 w-full opacity-40">
          {CANDLES.map(([o, h, l, c], i) => {
            const x = 10 + i * 19.5;
            const up = c >= o;
            const color = up ? "#E53935" : "#1E88E5";
            const y = (v: number) => 105 - v;
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={y(h)} y2={y(l)} stroke={color} strokeWidth="1.5" />
                <rect x={x - 5} width="10" y={y(Math.max(o, c))} height={Math.max(2, Math.abs(c - o))} rx="1.5" fill={color} />
              </g>
            );
          })}
        </svg>
        <p className="mt-2 text-center text-sm text-muted">양봉 빨강 · 음봉 파랑 (모양 미리보기)</p>
      </div>

      <PhaseNotice phase={3} title={`${stock.stock_name} 차트 자동 분석`}>
        <p>최근 6개월 일봉에 이동평균선, 지지·저항선, 볼린저 밴드, 캔들 패턴 중 하나를 골라 그려드려요.</p>
      </PhaseNotice>
    </div>
  );
}
