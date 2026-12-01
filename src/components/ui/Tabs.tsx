"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem<K extends string> {
  key: K;
  label: ReactNode;
}

interface Props<K extends string> {
  items: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  /** 탭 패널 id 접두어 (aria-controls 연결용) */
  idPrefix?: string;
  /**
   * "scroll"(기본): 한 줄, 넘치면 가로 스크롤
   * "grid": 좁은 칸(부모 @container 36rem 미만)에서는 2칸씩 (홀수면 마지막 탭이 한 줄 차지), 넓으면 한 줄
   */
  layout?: "scroll" | "grid";
}

/** 접근성 탭 바: 좌우 화살표로 이동, 각 탭 최소 48px. 탭마다 칸을 나누고, 고른 탭은 진하게 채움 */
export function Tabs<K extends string>({ items, value, onChange, ariaLabel, idPrefix, layout = "scroll" }: Props<K>) {
  const auto = useId();
  const prefix = idPrefix ?? auto;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent, idx: number) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % items.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].key);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`gap-1.5 rounded-2xl bg-surface-2 p-1.5 ${layout === "grid" ? "grid grid-cols-2 @xl:flex" : "flex overflow-x-auto"}`}
    >
      {items.map((t, i) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${prefix}-tab-${t.key}`}
            role="tab"
            type="button"
            aria-selected={active}
            aria-controls={`${prefix}-panel-${t.key}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.key)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-base font-semibold transition-all ${
              layout === "grid" ? "text-center leading-tight break-keep @xl:whitespace-nowrap" : "whitespace-nowrap"
            } ${
              // 2칸 격자에서 개수가 홀수면 마지막 탭은 한 줄을 다 씀
              layout === "grid" && items.length % 2 === 1 && i === items.length - 1 ? "col-span-2 @xl:col-span-1" : ""
            } ${
              // 탭이 많아도 한눈에 나뉘어 보이도록: 고른 탭은 진한 색으로 채우고, 나머지는 테두리 있는 칸으로
              active
                ? "bg-primary font-bold text-on-primary shadow-card"
                : "border border-line bg-surface text-muted hover:border-muted/50 hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  idPrefix,
  tabKey,
  children,
}: {
  idPrefix: string;
  tabKey: string;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${tabKey}`}
      aria-labelledby={`${idPrefix}-tab-${tabKey}`}
      className="min-h-0 flex-1"
    >
      {children}
    </div>
  );
}
