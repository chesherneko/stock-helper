/** 국내 표준: 상승 빨강 ▲ / 하락 파랑 ▼ / 보합 회색 */
export function changeColorClass(rate: number): string {
  if (rate > 0) return "text-up";
  if (rate < 0) return "text-down";
  return "text-flat";
}

export function ChangeRate({ rate, className = "" }: { rate: number; className?: string }) {
  const sign = rate > 0 ? "▲" : rate < 0 ? "▼" : "-";
  const label = rate > 0 ? "상승" : rate < 0 ? "하락" : "보합";
  return (
    <span className={`font-bold tabular-nums ${changeColorClass(rate)} ${className}`}>
      <span aria-hidden>{sign} </span>
      <span className="sr-only">{label} </span>
      {Math.abs(rate).toFixed(2)}%
    </span>
  );
}
