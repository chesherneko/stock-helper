import type { ReactNode } from "react";

export type BadgeTone = "good" | "danger" | "neutral" | "info" | "up" | "down";

const TONE: Record<BadgeTone, string> = {
  good: "border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
  danger: "border-up/60 bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
  neutral: "border-amber-500/60 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200",
  info: "border-line bg-surface-2 text-muted",
  up: "border-up/60 bg-red-50 text-up dark:bg-red-500/10",
  down: "border-down/60 bg-blue-50 text-down dark:bg-blue-500/10",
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${TONE[tone]} ${className}`}
    >
      {icon && (
        <span aria-hidden className="text-[0.7rem]">
          {icon}
        </span>
      )}
      {children}
    </span>
  );
}

export function MarketBadge({ market }: { market: string }) {
  return (
    <span className="text-muted">
      {market === "KOSPI" ? "코스피" : market === "KOSDAQ" ? "코스닥" : market}
    </span>
  );
}

export function SampleTag() {
  return (
    <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-xs font-semibold text-muted">
      예시
    </span>
  );
}
