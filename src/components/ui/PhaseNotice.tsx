/**
 * 공용 로딩 스켈레톤.
 * (예전 Phase 2~4 자리 안내 PhaseNotice 는 모든 기능이 들어와 지웠어요. 파일 이름만 그대로 둡니다.)
 */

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
