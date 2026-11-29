"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, KeyRound, MessageSquareText, Moon, RotateCw, Sun, Timer, Type } from "lucide-react";
import type { AfterHoursItem, BriefingTodayResponse, MarketIndexQuote, MoodLevel, StockSearchItem } from "@/types";
import { api } from "@/lib/client/api";
import { type MarketStatus, kstTime } from "@/lib/briefing/kst";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { SearchBox } from "./SearchBox";
import { useApp } from "./AppProvider";
import { FeedbackModal } from "./FeedbackModal";

const MOOD: Record<MoodLevel, { tone: BadgeTone; icon: string; label: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "맑음" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "보합" },
  CAUTION: { tone: "danger", icon: "🔴", label: "주의" },
};

/** [Phase 6] 상단 장 상태 배지 */
const MARKET_BADGE: Record<MarketStatus, { label: string; className: string; dot: boolean }> = {
  MARKET_OPEN: {
    label: "장중",
    className: "bg-red-50 text-up dark:bg-red-500/15",
    dot: true,
  },
  PRE_MARKET: {
    label: "장 시작 전",
    className: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
    dot: false,
  },
  MARKET_CLOSED: {
    label: "장 마감 · 직전 종가",
    className: "bg-surface-2 text-muted",
    dot: false,
  },
};

function MarketStatusBadge({ status }: { status: MarketStatus }) {
  const b = MARKET_BADGE[status];
  return (
    <span
      role="status"
      aria-label={`시장 상태: ${b.label}`}
      className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold whitespace-nowrap ${b.className}`}
    >
      {b.dot && <span className="size-2 animate-pulse rounded-full bg-up" aria-hidden />}
      {b.label}
    </span>
  );
}

/** 탭을 다시 열었을 때 이만큼 지났으면 브리핑을 새로 받음 */
const BRIEFING_STALE_MS = 15 * 60_000;

type BriefingState =
  | { status: "loading" }
  | { status: "ready"; data: BriefingTodayResponse }
  | { status: "error"; message: string };

/** /api/briefing/today — 처음 열 때, 탭으로 돌아왔을 때(15분 경과), 새로고침 버튼을 눌렀을 때 */
function useBriefing() {
  const [state, setState] = useState<BriefingState>({ status: "loading" });
  const fetchedAt = useRef(0);
  const ctrl = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    fetchedAt.current = Date.now();
    try {
      const data = await api.getBriefing(c.signal);
      if (!c.signal.aborted) setState({ status: "ready", data });
    } catch (err) {
      if (c.signal.aborted) return;
      const message = err instanceof Error ? err.message : "아침 브리핑을 불러오지 못했어요.";
      // 이미 보여주던 브리핑이 있으면 그대로 둠
      setState((prev) => (prev.status === "ready" && prev.data.briefing ? prev : { status: "error", message }));
    }
  }, []);

  useEffect(() => {
    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - fetchedAt.current > BRIEFING_STALE_MS) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      ctrl.current?.abort();
    };
  }, [load]);

  return { state, reload: load };
}

/** "2026-11-28" → "11/28" */
function mmdd(date: string): string {
  const [, m, d] = date.split("-");
  return m && d ? `${m}/${d}` : date;
}

function formatIndexClose(q: MarketIndexQuote): string {
  const n = q.close.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return q.symbol === "KRW=X" ? `${n}원` : n;
}

function IndexCard({ q }: { q: MarketIndexQuote }) {
  return (
    <div className="rounded-xl bg-surface px-3 py-2.5 shadow-card">
      <div className="text-sm text-muted">{q.name}</div>
      <div className="mt-0.5 text-lg font-bold tabular-nums">{formatIndexClose(q)}</div>
      <ChangeRate rate={q.change_rate} className="text-[0.9375rem]" />
    </div>
  );
}

/**
 * [Phase 7] 전일 시간외 강세 TOP 5 칩. 누르면 종목 목록에서 업종까지 찾아 상세를 엽니다
 * (검색이 안 되면 브리핑에 담긴 이름·시장만으로 엽니다).
 */
function AfterHoursChips({ items }: { items: AfterHoursItem[] }) {
  const { selectStock } = useApp();
  const [busy, setBusy] = useState<string | null>(null);

  const open = async (i: AfterHoursItem) => {
    setBusy(i.stock_code);
    let stock: StockSearchItem = {
      stock_code: i.stock_code,
      stock_name: i.stock_name,
      market: i.market,
      custom_sector: "기타",
    };
    try {
      const res = await api.search(i.stock_code);
      const hit = res.items.find((s) => s.stock_code === i.stock_code);
      if (hit) stock = hit;
    } catch {
      /* 검색이 안 돼도 브리핑 정보로 엶 */
    }
    setBusy(null);
    selectStock(stock);
  };

  return (
    <div className="space-y-2">
      <p className="text-[0.9375rem] font-semibold">
        [전일 시간외 강세 TOP 5]{" "}
        <span className="text-sm font-normal text-muted">전날 상승 상위 종목 중 시간외 단일가가 종가보다 많이 오른 순</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {items.map((i) => (
          <button
            key={i.stock_code}
            type="button"
            onClick={() => void open(i)}
            disabled={busy !== null}
            aria-label={`${i.stock_name} 상세 열기, 시간외 상승 ${i.change_rate.toFixed(2)}%`}
            className="flex min-h-12 items-center gap-2 rounded-xl bg-surface px-3.5 text-base font-semibold shadow-card transition-colors hover:bg-surface-3 disabled:opacity-60"
          >
            <span>{i.stock_name}</span>
            <ChangeRate rate={i.change_rate} className="text-[0.9375rem]" />
          </button>
        ))}
      </div>
    </div>
  );
}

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
        pressed ? "bg-primary text-on-primary" : "text-ink hover:bg-surface-2"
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
    marketStatus,
    autoRefresh,
    toggleAutoRefresh,
  } = useApp();
  const [open, setOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);
  const headerRef = useRef<HTMLElement>(null);
  const { state: briefingState, reload: reloadBriefing } = useBriefing();
  const res = briefingState.status === "ready" ? briefingState.data : null;
  const b = res?.briefing ?? null;
  const mood = b ? MOOD[b.mood_level] : null;
  const dateLabel = res?.briefing_date ? (res.is_today ? "오늘" : `${mmdd(res.briefing_date)} 기준`) : null;
  const generated = b?.generated_at ? new Date(b.generated_at) : null;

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
    <>
      <header ref={headerRef} className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1680px] flex-col gap-3 px-4 py-3 wide:px-6">
          {/* ── 1행: 로고 · 검색 · 도구 ── */}
          <div className="flex flex-col gap-2 wide:flex-row wide:items-center wide:gap-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-on-primary">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden>
                  <path
                    d="M4 16l5-5 3.5 3L20 6.5"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="20" cy="6.5" r="2" fill="#E53935" />
                </svg>
              </span>
              <h1 className="text-lg font-bold tracking-tight">주식 도우미</h1>
              <MarketStatusBadge status={marketStatus} />
            </div>

            <div className="min-w-0 flex-1 wide:max-w-2xl">
              <SearchBox />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto wide:ml-auto">
              <ToolButton
                onClick={() => {
                  void refreshWatchlist();
                  void reloadBriefing();
                }}
                disabled={watchlistLoading}
                icon={<RotateCw className={`size-[1.15rem] ${watchlistLoading ? "animate-spin" : ""}`} aria-hidden />}
              >
                <span>새로고침</span>
                <span className="font-normal text-muted tabular-nums">{updated}</span>
              </ToolButton>
              <ToolButton
                pressed={autoRefresh}
                onClick={toggleAutoRefresh}
                icon={<Timer className="size-[1.15rem]" aria-hidden />}
              >
                <span title="켜 두면 장중(평일 08:55~15:35)에 화면이 보일 때만 2분마다 히트맵·관심종목 시세를 새로 받아요">
                  자동 갱신
                </span>
                {autoRefresh && (
                  <span className="font-normal tabular-nums opacity-80">
                    {marketStatus === "MARKET_OPEN" ? "2분" : "장중만"}
                  </span>
                )}
              </ToolButton>
              <span className="mx-1 h-6 w-px shrink-0 bg-line" aria-hidden />
              <ToolButton
                pressed={largeText}
                onClick={toggleLargeText}
                icon={<Type className="size-[1.15rem]" aria-hidden />}
              >
                큰 글씨
              </ToolButton>
              <ToolButton
                pressed={dark}
                onClick={toggleDark}
                icon={
                  dark ? (
                    <Moon className="size-[1.15rem]" aria-hidden />
                  ) : (
                    <Sun className="size-[1.15rem]" aria-hidden />
                  )
                }
              >
                다크모드
              </ToolButton>
              <ToolButton onClick={openPinModal} icon={<KeyRound className="size-[1.15rem]" aria-hidden />}>
                PIN 변경
              </ToolButton>
              <ToolButton
                onClick={() => setFeedbackOpen(true)}
                icon={<MessageSquareText className="size-[1.15rem]" aria-hidden />}
              >
                문의
              </ToolButton>
            </div>
          </div>

          {/* ── 2행: 아침 1분 브리핑 ── */}
          <div className="rounded-2xl bg-surface-2">
            {!b || !mood ? (
              <div className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2" aria-live="polite">
                <span className="text-sm font-semibold text-muted">☀️ 아침 1분 브리핑</span>
                <span className="text-[0.9375rem] text-muted">
                  {briefingState.status === "loading"
                    ? "브리핑을 불러오는 중이에요…"
                    : briefingState.status === "error"
                      ? briefingState.message
                      : (res?.notice ?? "아직 저장된 아침 브리핑이 없어요.")}
                </span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setOpen((o) => !o)}
                  aria-expanded={open}
                  aria-controls="briefing-detail"
                  className="flex min-h-12 w-full flex-wrap items-center gap-x-5 gap-y-1.5 rounded-2xl px-4 py-2 text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-muted">
                    ☀️ 아침 1분 브리핑
                    {dateLabel && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                          res?.is_today ? "bg-primary text-on-primary" : "bg-surface-3 text-muted"
                        }`}
                      >
                        {dateLabel}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone={mood.tone} icon={mood.icon}>
                      {mood.label}
                    </Badge>
                    <span className="font-semibold">{b.mood_one_line}</span>
                  </span>
                  {b.fx_summary && (
                    <span className="flex items-center gap-2">
                      <span className="text-sm text-muted">환율</span>
                      <span className="font-semibold">{b.fx_summary}</span>
                    </span>
                  )}
                  {b.hot_themes.length > 0 && (
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm text-muted">테마</span>
                      {b.hot_themes.map((t) => (
                        <span key={t} className="rounded-lg bg-surface px-2 py-0.5 text-sm font-semibold shadow-card">
                          {t}
                        </span>
                      ))}
                    </span>
                  )}
                  <span className="ml-auto flex items-center gap-1 text-sm font-semibold text-muted">
                    {open ? "접기" : "자세히"}
                    <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
                  </span>
                </button>
                {open && (
                  <div
                    id="briefing-detail"
                    className="max-h-[60vh] space-y-3 overflow-y-auto border-t border-line px-4 py-3"
                  >
                    {b.indices.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                        {b.indices.map((q) => (
                          <IndexCard key={q.symbol} q={q} />
                        ))}
                      </div>
                    )}
                    {b.indices.length < 5 && <p className="text-sm text-muted">일부 지표는 받아오지 못해 빠졌어요.</p>}
                    {b.after_hours_top.length > 0 && <AfterHoursChips items={b.after_hours_top} />}
                    <ul className="space-y-1.5 text-base">
                      {b.detail_bullets.map((line, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-muted" aria-hidden />
                          {line}
                        </li>
                      ))}
                    </ul>
                    <p className="text-sm text-muted">
                      {generated && !Number.isNaN(generated.getTime())
                        ? `${mmdd(b.briefing_date)} ${kstTime(generated)} 생성 · `
                        : ""}
                      지수·환율 수치는 Yahoo Finance 실제 값
                      {b.after_hours_top.length > 0 ? ", 시간외 등락률은 네이버 금융 값" : ""},{" "}
                      {b.ai_generated
                        ? "문장은 Gemini AI가 뉴스 제목으로 정리했어요."
                        : "AI 해설 없이 수치만 정리했어요."}{" "}
                      투자 판단은 직접 확인해 주세요.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </header>
      {/* header 의 backdrop-blur 안에 두면 fixed 위치가 header 기준이 되므로 바깥에 둠 */}
      <FeedbackModal open={feedbackOpen} onClose={closeFeedback} />
    </>
  );
}
