import type { ReactNode } from "react";
import { Hourglass } from "lucide-react";

/** Phase 2~4 플레이스홀더 안내 */
export function PhaseNotice({
  phase,
  title,
  children,
}: {
  phase: 2 | 3 | 4;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex gap-4 rounded-2xl bg-surface-2 p-5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-muted shadow-card">
        <Hourglass className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="mb-0.5 text-sm font-semibold text-muted">Phase {phase}에서 열려요</p>
        <h3 className="mb-1.5 text-lg font-bold">{title}</h3>
        {children && <div className="space-y-1 text-base leading-relaxed text-muted">{children}</div>}
      </div>
    </div>
  );
}

/** 데이터 자리 표시용 스켈레톤 줄 */
export function SkeletonLines({ rows = 3 }: { rows?: number }) {
  const widths = ["w-11/12", "w-9/12", "w-10/12", "w-7/12", "w-8/12"];
  return (
    <div className="space-y-2.5" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`skeleton h-4 ${widths[i % widths.length]}`} />
      ))}
    </div>
  );
}
