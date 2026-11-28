import type { StockSearchItem } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { PhaseNotice } from "@/components/ui/PhaseNotice";

const CARDS = ["매출·영업이익 추세", "부채비율", "현금성 자산", "적자 여부"];

export function FinancialTab({ stock }: { stock: StockSearchItem }) {
  return (
    <div className="flex flex-col gap-4">
      <PhaseNotice phase={2} title={`${stock.stock_name} 3초 재무 신호등`}>
        <p>Open DART 재무제표로 재무 상태를 신호등 하나로 알려드릴 예정입니다.</p>
      </PhaseNotice>
      <div className="flex flex-wrap gap-2">
        <Badge tone="good" icon="🟢">재무 안정</Badge>
        <Badge tone="neutral" icon="🟡">실적 부진</Badge>
        <Badge tone="danger" icon="🔴">상폐·자금난 주의</Badge>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {CARDS.map((c) => (
          <div key={c} className="min-h-20 rounded-xl border border-line bg-surface-2 p-3">
            <p className="text-sm font-bold text-muted">{c}</p>
            <p className="text-lg font-bold text-muted">—</p>
          </div>
        ))}
      </div>
    </div>
  );
}
