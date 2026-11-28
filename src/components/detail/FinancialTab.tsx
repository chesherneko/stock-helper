import type { StockSearchItem } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { PhaseNotice } from "@/components/ui/PhaseNotice";

const CARDS = ["매출·영업이익", "부채비율", "현금성 자산", "적자 여부"];

export function FinancialTab({ stock }: { stock: StockSearchItem }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="good" icon="🟢">재무 안정</Badge>
        <Badge tone="neutral" icon="🟡">실적 부진</Badge>
        <Badge tone="danger" icon="🔴">상폐·자금난 주의</Badge>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {CARDS.map((c) => (
          <div key={c} className="rounded-2xl border border-line p-4">
            <p className="mb-2 text-sm font-semibold text-muted">{c}</p>
            <div className="skeleton h-6 w-20" />
          </div>
        ))}
      </div>
      <PhaseNotice phase={2} title={`${stock.stock_name} 3초 재무 신호등`}>
        <p>Open DART 재무제표로 재무 상태를 신호등 하나로 알려드려요.</p>
      </PhaseNotice>
    </div>
  );
}
