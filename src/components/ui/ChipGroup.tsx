"use client";

/** 칩 하나: 이름 + (있으면) 개수 */
export interface ChipItem<K extends string> {
  id: K;
  label: string;
  count?: number;
}

const NAV_CLASS = {
  /**
   * 상세 탭 맨 위 칩 줄: 줄바꿈하고, 스크롤해도 위에 붙어 있음.
   * sticky 는 스크롤 상자의 안쪽 여백만큼 내려와 붙으므로 패널·서랍이 알려 주는 --detail-pad 만큼 끌어올림.
   */
  sticky: "sticky top-[calc(-1*var(--detail-pad,0px))] z-10 -mx-1 bg-surface px-1 py-2",
  /** 목록 필터 칩 줄: 900px 미만은 한 줄 가로 스크롤, 넓은 화면은 줄바꿈 */
  scroll: "-mx-2 overflow-x-auto px-2 pb-1 [scrollbar-width:thin]",
} as const;

const LIST_CLASS = {
  sticky: "flex flex-wrap gap-2",
  scroll: "flex w-max gap-2 wide:w-auto wide:flex-wrap",
} as const;

/**
 * 하나만 고르는 동그란 칩 줄 (공용).
 * - 종목 상세의 항목 고르기(종목 정보·뉴스 공시): layout="sticky"
 * - 레이더·뉴스 목록 필터: layout="scroll"
 */
export function ChipGroup<K extends string>({
  label,
  items,
  value,
  onChange,
  layout,
}: {
  label: string;
  items: readonly ChipItem<K>[];
  value: K;
  onChange: (id: K) => void;
  layout: keyof typeof NAV_CLASS;
}) {
  return (
    <nav aria-label={label} className={NAV_CLASS[layout]}>
      <ul className={LIST_CLASS[layout]}>
        {items.map((s) => {
          const on = s.id === value;
          return (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChange(s.id)}
                className={`flex min-h-12 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-base font-semibold transition-colors ${
                  on ? "border-primary bg-primary text-on-primary" : "border-line bg-surface hover:bg-surface-2"
                }`}
              >
                {s.label}
                {s.count !== undefined && (
                  <span className={`text-sm tabular-nums ${on ? "opacity-80" : "text-muted"}`}>{s.count}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
