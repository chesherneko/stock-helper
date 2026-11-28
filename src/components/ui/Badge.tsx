import type { ReactNode } from "react";

export type BadgeTone = "good" | "danger" | "neutral" | "info" | "up" | "down";

const TONE: Record<BadgeTone, string> = {
  good: "border-green-600 text-green-800 bg-green-50 dark:text-green-300 dark:bg-green-950/40",
  danger: "border-up text-red-800 bg-red-50 dark:text-red-300 dark:bg-red-950/40",
  neutral: "border-yellow-500 text-yellow-900 bg-yellow-50 dark:text-yellow-200 dark:bg-yellow-950/40",
  info: "border-line text-muted bg-surface-2",
  up: "border-up text-up bg-red-50 dark:bg-red-950/30",
  down: "border-down text-down bg-blue-50 dark:bg-blue-950/30",
};

/** SPEC 3.2: 색상만 쓰지 않고 아이콘 + 텍스트 + 테두리를 함께 표시 */
export function Badge({
  tone,
  icon,
  children,
  className = "",
}: {
  tone: BadgeTone;
  icon?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-sm font-bold ${TONE[tone]} ${className}`}
    >
      {icon && <span aria-hidden>{icon}</span>}
      {children}
    </span>
  );
}

export function MarketBadge({ market }: { market: string }) {
  return (
    <span className="rounded-md border border-line px-1.5 py-0.5 text-xs font-bold text-muted">
      {market === "KOSPI" ? "코스피" : market === "KOSDAQ" ? "코스닥" : market}
    </span>
  );
}

export function SampleTag() {
  return (
    <span className="rounded-md border border-dashed border-muted px-1.5 py-0.5 text-xs font-bold text-muted">
      예시
    </span>
  );
}
