"use client";

/** 2~3개 중 하나를 고르는 토글 (버튼 최소 높이 48px) */
export function Segmented<K extends string>({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: K;
  onChange: (v: K) => void;
  items: { value: K; label: string }[];
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl bg-surface-2 p-1">
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.value)}
            className={`flex min-h-12 items-center rounded-lg px-3.5 text-[0.9375rem] font-semibold transition-colors ${
              on ? "bg-surface text-ink shadow-card dark:bg-surface-3" : "text-muted hover:text-ink"
            }`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
