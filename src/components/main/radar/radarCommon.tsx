"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import type { RadarImpact } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/Badge";

/**
 * [공시·테마 레이더] 공용 화면 조각.
 * 탭을 오가도 방금 본 결과를 바로 보여 주도록 브라우저 메모리에 결과를 잠깐 보관합니다.
 */

const memo = new Map<string, { data: unknown; at: number }>();

export function useRadarData<T>(key: string, load: (force: boolean, signal: AbortSignal) => Promise<T>, ttlMs: number) {
  const cached = memo.get(key) as { data: T; at: number } | undefined;
  const [data, setData] = useState<T | null>(cached?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const run = useCallback(
    async (force: boolean, silent: boolean) => {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      if (silent || force) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await loadRef.current(force, ctrl.signal);
        if (ctrl.signal.aborted) return;
        memo.set(key, { data: res, at: Date.now() });
        setData(res);
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "불러오지 못했어요.");
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [key],
  );

  useEffect(() => {
    const hit = memo.get(key) as { data: T; at: number } | undefined;
    if (hit) {
      setData(hit.data);
      setLoading(false);
      if (Date.now() - hit.at >= ttlMs) void run(false, true);
    } else {
      setData(null);
      void run(false, false);
    }
    return () => ctrlRef.current?.abort();
  }, [key, ttlMs, run]);

  return {
    data,
    error,
    loading,
    refreshing,
    /** [새로고침]: 보던 내용을 두고 새로 받음 */
    refresh: useCallback(() => run(true, true), [run]),
    /** 오류 뒤 다시 시도 */
    retry: useCallback(() => run(false, false), [run]),
  };
}

/** 가로로 넘기는 칩 줄 (900px 미만은 한 줄 가로 스크롤, 넓은 화면은 줄바꿈) */
export function ScrollChips<K extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly { id: K; label: string; count?: number }[];
  value: K;
  onChange: (id: K) => void;
}) {
  return (
    <nav aria-label={label} className="-mx-2 overflow-x-auto px-2 pb-1 [scrollbar-width:thin]">
      <ul className="flex w-max gap-2 wide:w-auto wide:flex-wrap">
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
                {s.count !== undefined && <span className={`text-sm tabular-nums ${on ? "opacity-80" : "text-muted"}`}>{s.count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const IMPACT: Record<RadarImpact, { tone: BadgeTone; icon: string; label: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "호재" },
  CAUTION: { tone: "danger", icon: "🔴", label: "악재주의" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "중립" },
};

export function ImpactBadge({ impact }: { impact: RadarImpact }) {
  const s = IMPACT[impact];
  return (
    <Badge tone={s.tone} icon={s.icon}>
      {s.label}
    </Badge>
  );
}

/** 기준 시각 + [새로고침] */
export function SyncBar({
  syncedLabel,
  refreshing,
  onRefresh,
  children,
}: {
  syncedLabel: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      <div className="ml-auto flex items-center gap-2">
        {syncedLabel && <span className="text-sm text-muted tabular-nums">{syncedLabel}</span>}
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="flex min-h-12 items-center gap-1.5 rounded-xl bg-surface-2 px-4 text-[0.9375rem] font-semibold transition-colors hover:bg-surface-3 disabled:opacity-60"
        >
          <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
          {refreshing ? "불러오는 중" : "새로고침"}
        </button>
      </div>
    </div>
  );
}

/** ISO → "14:22" (한국 시간) */
export function hhmm(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** "2026-11-27" → "11월 27일" */
export function monthDay(ymd: string): string {
  const m = ymd.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[1])}월 ${Number(m[2])}일` : ymd;
}

export function EmptyBox({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-surface-2 p-5 text-base leading-relaxed text-muted">{children}</p>;
}

export function HintLine({ children }: { children: ReactNode }) {
  return <p className="text-[0.9375rem] leading-relaxed text-muted break-keep">{children}</p>;
}
