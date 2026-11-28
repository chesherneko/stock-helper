"use client";

import { useEffect, useRef, useState } from "react";
import type { MoodLevel } from "@/types";
import { SAMPLE_BRIEFING } from "@/lib/data/sampleBriefing";
import { Badge, SampleTag, type BadgeTone } from "@/components/ui/Badge";
import { SearchBox } from "./SearchBox";
import { useApp } from "./AppProvider";

const MOOD: Record<MoodLevel, { tone: BadgeTone; icon: string; label: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "맑음" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "보통" },
  CAUTION: { tone: "danger", icon: "🔴", label: "주의" },
};

function ToggleButton({
  pressed,
  onClick,
  children,
  label,
}: {
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      className={`min-h-12 shrink-0 rounded-xl border-2 px-3 text-base font-bold whitespace-nowrap transition-colors ${
        pressed ? "border-accent bg-accent text-white dark:text-black" : "border-line bg-surface hover:border-accent"
      }`}
    >
      {children}
    </button>
  );
}

export function TopBriefingBar() {
  const {
    largeText,
    toggleLargeText,
    dark,
    toggleDark,
    openPinModal,
    refreshWatchlist,
    watchlistLoading,
    lastUpdated,
  } = useApp();
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // 우측 상세 패널의 sticky 위치 계산용으로 상단 바 높이를 CSS 변수에 기록
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty("--topbar-h", `${el.offsetHeight}px`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const b = SAMPLE_BRIEFING; // Phase 4: /api/briefing/today 로 교체
  const mood = MOOD[b.mood_level];

  return (
    <header ref={headerRef} className="sticky top-0 z-30 border-b border-line bg-surface/95 shadow-sm backdrop-blur">
      <div className="mx-auto flex max-w-[1800px] flex-col gap-2 px-3 py-2 wide:px-5">
        {/* ── 아침 브리핑 요약 바 ── */}
        <div className="flex items-center gap-3">
          <h1 className="hidden shrink-0 text-xl font-extrabold wide:block">📈 주식 도우미</h1>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="briefing-detail"
            className="flex min-h-12 flex-1 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border-2 border-line bg-surface-2 px-3 py-1.5 text-left hover:border-accent"
          >
            <span className="flex items-center gap-2">
              <span className="text-sm font-bold text-muted">아침 1분 브리핑</span>
              {b.is_sample && <SampleTag />}
            </span>
            <span className="flex items-center gap-2">
              <span className="text-sm font-bold text-muted">미 증시</span>
              <Badge tone={mood.tone} icon={mood.icon}>
                {mood.label}
              </Badge>
              <span className="text-base font-semibold">{b.mood_one_line}</span>
            </span>
            <span className="text-base">💱 {b.fx_summary}</span>
            <span className="text-base">
              🔥 <span className="font-bold">{b.hot_themes.join(" · ")}</span>
            </span>
            <span className="ml-auto text-sm font-bold text-accent" aria-hidden>
              {open ? "접기 ▲" : "자세히 ▼"}
            </span>
          </button>
        </div>

        {open && (
          <div
            id="briefing-detail"
            className="rounded-xl border-2 border-line bg-surface-2 px-4 py-3"
          >
            <ul className="list-disc space-y-1 pl-5 text-base">
              {b.detail_bullets.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {/* ── 검색 + 설정 ── */}
        <div className="flex flex-col gap-2 wide:flex-row wide:items-center">
          <div className="min-w-0 flex-1">
            <SearchBox />
          </div>
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => void refreshWatchlist()}
              disabled={watchlistLoading}
              className="flex min-h-12 shrink-0 items-center gap-1 rounded-xl border-2 border-line bg-surface px-3 text-base font-bold whitespace-nowrap hover:border-accent disabled:opacity-60"
            >
              <span aria-hidden className={watchlistLoading ? "animate-spin" : ""}>
                🔄
              </span>
              새로고침
              <span className="text-sm font-normal text-muted tabular-nums">
                {lastUpdated
                  ? lastUpdated.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })
                  : "--:--"}
              </span>
            </button>
            <ToggleButton pressed={largeText} onClick={toggleLargeText}>
              🔠 큰 글씨
            </ToggleButton>
            <ToggleButton pressed={dark} onClick={toggleDark}>
              🌙 다크모드
            </ToggleButton>
            <ToggleButton onClick={openPinModal}>🔐 PIN 변경</ToggleButton>
          </div>
        </div>
      </div>
    </header>
  );
}
