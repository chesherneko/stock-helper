import type { StockSearchItem } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { PhaseNotice, SkeletonLines } from "@/components/ui/PhaseNotice";

export function IssueTab({ stock }: { stock: StockSearchItem }) {
  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-line p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-bold">왜 움직였을까?</h3>
          <div className="flex gap-1.5">
            <Badge tone="good" icon="🟢">호재</Badge>
            <Badge tone="danger" icon="🔴">악재주의</Badge>
            <Badge tone="neutral" icon="🟡">단순수급</Badge>
          </div>
        </div>
        <SkeletonLines rows={3} />
      </section>
      <PhaseNotice phase={2} title={`${stock.stock_name} 이슈 요약`}>
        <p>최근 24시간 뉴스와 7일 공시를 모아 한 줄 원인과 세 줄 이유로 정리해 드려요.</p>
        <p>원문 기사 링크와 공시의 쉬운 풀이도 함께 보여드립니다.</p>
      </PhaseNotice>
    </div>
  );
}
