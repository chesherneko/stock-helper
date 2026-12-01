/** 공용 로딩 표시: 스켈레톤 줄과, 안내 문구가 붙은 로딩 상자 */

import type { ReactNode } from "react";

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

/**
 * "…모으고 있어요" 문구 + 스켈레톤 줄.
 * 목록·카드 자리는 테두리 상자(boxed), 다른 상자 안에 들어갈 때는 boxed={false}.
 */
export function LoadingBox({
  message,
  rows = 5,
  boxed = true,
  small = false,
}: {
  message: ReactNode;
  rows?: number;
  boxed?: boolean;
  /** 작은 글씨 (요약 상자 안 등) */
  small?: boolean;
}) {
  return (
    <div className={boxed ? "rounded-2xl border border-line p-5" : undefined} aria-busy="true">
      <p className={small ? "mb-2 text-sm text-muted" : "mb-3 text-[0.9375rem] text-muted"}>{message}</p>
      <SkeletonLines rows={rows} />
    </div>
  );
}
