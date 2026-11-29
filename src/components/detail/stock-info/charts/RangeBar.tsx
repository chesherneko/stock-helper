"use client";

/**
 * 공용 범위 막대: 52주 최저~최고 위치 바 / 목표가 최저~최고 범위 바.
 * 값이 범위를 벗어나면 핀을 양 끝에 붙이고(clamp), 위쪽 글자로 실제 값을 알려 줍니다.
 * 글자는 HTML 이라 [큰 글씨] 모드에서 함께 커집니다.
 */
export interface RangeMark {
  value: number;
  label: string;
}

function placeStyle(pct: number): { left: string; transform: string } {
  // 끝 쪽 글자가 카드 밖으로 나가지 않도록 기준점을 바꿈
  const shift = pct < 18 ? "0%" : pct > 82 ? "-100%" : "-50%";
  return { left: `${pct}%`, transform: `translateX(${shift})` };
}

export function RangeBar({
  low,
  high,
  value,
  valueLabel,
  lowLabel,
  highLabel,
  marks = [],
  ariaLabel,
}: {
  low: number;
  high: number;
  value: number;
  valueLabel: string;
  lowLabel: string;
  highLabel: string;
  marks?: RangeMark[];
  ariaLabel: string;
}) {
  const span = high - low;
  const at = (v: number) => (span > 0 ? Math.min(100, Math.max(0, ((v - low) / span) * 100)) : 50);
  const pin = at(value);

  return (
    <div role="img" aria-label={ariaLabel} className="flex flex-col gap-1.5">
      <div className="relative h-7">
        <span
          className="absolute top-0 whitespace-nowrap rounded-md bg-primary px-2 py-0.5 text-sm font-bold text-on-primary tabular-nums"
          style={placeStyle(pin)}
        >
          {valueLabel}
        </span>
      </div>
      <div className="relative h-3 rounded-full bg-surface-3">
        <div className="absolute inset-y-0 left-0 rounded-full bg-ink/25" style={{ width: `${pin}%` }} />
        {marks.map((m) => (
          <span
            key={m.label}
            className="absolute -top-1 h-5 w-0.5 -translate-x-1/2 rounded bg-muted"
            style={{ left: `${at(m.value)}%` }}
            aria-hidden
          />
        ))}
        <span
          className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ink bg-surface shadow-card"
          style={{ left: `${pin}%` }}
          aria-hidden
        />
      </div>
      {marks.length > 0 && (
        <div className="relative h-6">
          {marks.map((m) => (
            <span
              key={m.label}
              className="absolute top-0 whitespace-nowrap text-sm font-semibold text-muted tabular-nums"
              style={placeStyle(at(m.value))}
            >
              {m.label}
            </span>
          ))}
        </div>
      )}
      <div className="flex justify-between gap-3 text-sm text-muted tabular-nums">
        <span>{lowLabel}</span>
        <span className="text-right">{highLabel}</span>
      </div>
    </div>
  );
}
