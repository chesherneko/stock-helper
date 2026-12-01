import type { StockQuote } from "@/types";
import { ChangeRate } from "./ChangeRate";
import { won } from "@/lib/format/money";

/**
 * [Phase 5] 현재가(콤마) + 등락률.
 * quote: undefined = 아직 안 받음, null = 받지 못함.
 */
export function QuoteCell({
  quote,
  loading,
}: {
  quote: StockQuote | null | undefined;
  loading: boolean;
}) {
  const priceClass = "text-lg font-semibold";
  const rateClass = "text-base";

  if (quote === undefined && loading) {
    return (
      <span className="flex shrink-0 flex-col items-end gap-1.5" aria-label="현재가 불러오는 중">
        <span className="skeleton h-4 w-16" />
        <span className="skeleton h-3 w-12" />
      </span>
    );
  }
  if (!quote) {
    return (
      <span className="shrink-0 text-right">
        <span className={`block text-muted tabular-nums ${priceClass}`}>—</span>
        <span className="block text-xs text-muted">시세 없음</span>
      </span>
    );
  }
  return (
    <span className="shrink-0 text-right">
      <span className={`block tabular-nums ${priceClass}`}>{won(quote.price)}</span>
      <ChangeRate rate={quote.change_pct} className={`block ${rateClass}`} />
    </span>
  );
}

/** 상세 헤더용: 종목명 옆에 한 줄로 "179,500원 ▲ 4.79%" */
export function InlineQuote({ quote, loading }: { quote: StockQuote | null | undefined; loading: boolean }) {
  if (quote === undefined && loading) {
    return <span className="skeleton inline-block h-5 w-28 shrink-0 align-middle" aria-label="현재가 불러오는 중" />;
  }
  if (!quote) return null;
  return (
    <span className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-lg font-bold tabular-nums">{won(quote.price)}</span>
      <ChangeRate rate={quote.change_pct} className="text-base" />
    </span>
  );
}
