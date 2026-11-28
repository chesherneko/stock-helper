"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, KeyRound, Moon, RotateCw, Sun, Type } from "lucide-react";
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

function ToolButton({
  pressed,
  onClick,
  icon,
  children,
  disabled,
}: {
  pressed?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      disabled={disabled}
      className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors disabled:opacity-60 ${
        pressed
          ? "bg-primary text-on-primary"
          : "text-ink hover:bg-surface-2"
      }`}
    >
      {icon}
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
  const b = SAMPLE_BRIEFING; // Phase 4: /api/briefing/today 로 교체
  const mood = MOOD[b.mood_level];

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

  const updated = lastUpdated
    ? lastUpdated.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false })
    : "--:--";

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-xl"
    >
      <div className="mx-auto flex max-w-[1680px] flex-col gap-3 px-4 py-3 wide:px-6">
        {/* ── 1행: 로고 · 검색 · 도구 ── */}
        <div className="flex flex-col gap-2 wide:flex-row wide:items-center wide:gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-on-primary">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden>
                <path d="M4 16l5-5 3.5 3L20 6.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="20" cy="6.5" r="2" fill="#E53935" />
              </svg>
            </span>
            <h1 className="text-lg font-bold tracking-tight">주식 도우미</h1>
          </div>

          <div className="min-w-0 flex-1 wide:max-w-2xl">
            <SearchBox />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto wide:ml-auto">
            <ToolButton
              onClick={() => void refreshWatchlist()}
              disabled={watchlistLoading}
              icon={<RotateCw className={`size-[1.15rem] ${watchlistLoading ? "animate-spin" : ""}`} aria-hidden />}
            >
              <span>새로고침</span>
              <span className="font-normal text-muted tabular-nums">{updated}</span>
            </ToolButton>
            <span className="mx-1 h-6 w-px shrink-0 bg-line" aria-hidden />
            <ToolButton pressed={largeText} onClick={toggleLargeText} icon={<Type className="size-[1.15rem]" aria-hidden />}>
              큰 글씨
            </ToolButton>
            <ToolButton
              pressed={dark}
              onClick={toggleDark}
              icon={dark ? <Moon className="size-[1.15rem]" aria-hidden /> : <Sun className="size-[1.15rem]" aria-hidden />}
            >
              다크모드
            </ToolButton>
            <ToolButton onClick={openPinModal} icon={<KeyRound className="size-[1.15rem]" aria-hidden />}>
              PIN 변경
            </ToolButton>
          </div>
        </div>

        {/* ── 2행: 아침 1분 브리핑 ── */}
        <div className="rounded-2xl bg-surface-2">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="briefing-detail"
            className="flex min-h-12 w-full flex-wrap items-center gap-x-5 gap-y-1.5 rounded-2xl px-4 py-2 text-left"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-muted">
              ☀️ 아침 1분 브리핑 {b.is_sample && <SampleTag />}
            </span>
            <span className="flex items-center gap-2">
              <span className="text-sm text-muted">미 증시</span>
              <Badge tone={mood.tone} icon={mood.icon}>
                {mood.label}
              </Badge>
              <span className="font-semibold">{b.mood_one_line}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-sm text-muted">환율</span>
              <span className="font-semibold">{b.fx_summary}</span>
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm text-muted">테마</span>
              {b.hot_themes.map((t) => (
                <span key={t} className="rounded-lg bg-surface px-2 py-0.5 text-sm font-semibold shadow-card">
                  {t}
                </span>
              ))}
            </span>
            <span className="ml-auto flex items-center gap-1 text-sm font-semibold text-muted">
              {open ? "접기" : "자세히"}
              <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            </span>
          </button>
          {open && (
            <ul id="briefing-detail" className="space-y-1.5 border-t border-line px-4 py-3 text-base">
              {b.detail_bullets.map((line, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-muted" aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </header>
  );
}
