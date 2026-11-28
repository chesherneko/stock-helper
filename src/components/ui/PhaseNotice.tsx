import type { ReactNode } from "react";

/** Phase 2~4 플레이스홀더 안내 카드 */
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
    <div className="rounded-2xl border-2 border-dashed border-line bg-surface-2 p-5">
      <p className="mb-1 text-sm font-bold text-accent">🛠️ 준비 중 · Phase {phase}</p>
      <h3 className="mb-2 text-lg font-bold">{title}</h3>
      {children && <div className="space-y-2 text-base text-muted">{children}</div>}
    </div>
  );
}
