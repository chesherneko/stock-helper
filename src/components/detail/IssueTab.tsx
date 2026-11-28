import type { StockSearchItem } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { PhaseNotice } from "@/components/ui/PhaseNotice";

export function IssueTab({ stock }: { stock: StockSearchItem }) {
  return (
    <div className="flex flex-col gap-4">
      <PhaseNotice phase={2} title={`"${stock.stock_name}, 왜 움직여?"`}>
        <p>최근 24시간 뉴스와 7일 공시를 모아 한 줄 원인 + 3줄 상세 이유로 요약해 드릴 예정입니다.</p>
        <p>원문 기사 링크 3~5건과 주요 공시의 쉬운 풀이도 함께 보여드립니다.</p>
      </PhaseNotice>
      <div>
        <p className="mb-2 text-sm font-bold text-muted">이런 배지가 붙을 거예요</p>
        <div className="flex flex-wrap gap-2">
          <Badge tone="good" icon="🟢">호재</Badge>
          <Badge tone="danger" icon="🔴">악재주의</Badge>
          <Badge tone="neutral" icon="🟡">단순수급</Badge>
        </div>
      </div>
    </div>
  );
}
