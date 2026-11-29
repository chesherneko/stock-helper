"use client";

import type { ReactNode } from "react";
import { AlertCircle, Info, RefreshCw } from "lucide-react";
import { formatKst } from "@/lib/client/useStockResource";
import type { AutoRetryState } from "@/lib/client/useAutoRetry";

/** [새로고침] 버튼 + 기준 시각 */
export function RefreshRow({
  generatedAt,
  cached,
  refreshing,
  onRefresh,
}: {
  generatedAt: string;
  cached: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted">
        {formatKst(generatedAt)} 기준{cached ? " · 저장된 결과" : ""}
      </p>
      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        className="flex min-h-12 items-center gap-1.5 rounded-xl bg-surface-2 px-4 text-[0.9375rem] font-semibold transition-colors hover:bg-surface-3 disabled:opacity-60"
      >
        <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
        {refreshing ? "새로 불러오는 중" : "새로고침"}
      </button>
    </div>
  );
}

/** AI 자동 재시도 진행 안내 (기다리는 중 / 다시 시도하는 중 / 다 실패) */
export function AutoRetryNote({ state, busy }: { state: AutoRetryState; busy: boolean }) {
  let text: string | null = null;
  if (busy && state.attempt > 0) text = `AI 요약을 다시 만들고 있어요… (${state.attempt}/${state.max})`;
  else if (state.waiting)
    text = `AI가 잠시 붐벼요. ${state.delaySec}초 뒤에 자동으로 다시 시도할게요 (${state.attempt + 1}/${state.max}).`;
  else if (state.exhausted) text = "자동으로 다시 시도했지만 아직 붐벼요. 몇 분 뒤에 새로고침해 주세요.";
  if (!text) return null;
  return (
    <p role="status" className="flex gap-2 rounded-2xl bg-surface-2 p-4 text-[0.9375rem] leading-relaxed text-muted">
      <RefreshCw className={`mt-[0.2rem] size-4 shrink-0 ${busy || state.waiting ? "animate-spin" : ""}`} aria-hidden />
      <span>{text}</span>
    </p>
  );
}

/** 키 누락·일시 오류 등 한국어 안내 */
export function NoticeList({ notices }: { notices: string[] }) {
  if (!notices.length) return null;
  return (
    <ul className="space-y-1.5 rounded-2xl bg-surface-2 p-4 text-[0.9375rem] leading-relaxed text-muted">
      {notices.map((n) => (
        <li key={n} className="flex gap-2">
          <Info className="mt-[0.2rem] size-4 shrink-0" aria-hidden />
          <span>{n}</span>
        </li>
      ))}
    </ul>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-line p-5">
      <p className="flex gap-2 text-base font-semibold">
        <AlertCircle className="mt-[0.2rem] size-5 shrink-0 text-muted" aria-hidden />
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-12 rounded-xl bg-primary px-5 font-semibold text-on-primary hover:opacity-90"
      >
        다시 시도
      </button>
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="text-lg font-bold">{children}</h3>
      {aside}
    </div>
  );
}

export function SourceTag({ ai }: { ai: boolean }) {
  return (
    <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-xs font-semibold text-muted">
      {ai ? "AI 요약" : "기본 정리"}
    </span>
  );
}

/**
 * 상세 탭 맨 위 칩 줄: 누른 항목 하나만 보여 주는 토글 (종목 정보·뉴스 공시 탭 공용).
 * 스크롤해도 위에 붙어 있음. sticky 는 스크롤 상자의 안쪽 여백만큼 내려와 붙으므로,
 * 패널·서랍이 알려 주는 --detail-pad 만큼 끌어올림.
 */
export function ChipBar<K extends string>({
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
    <nav aria-label={label} className="sticky top-[calc(-1*var(--detail-pad,0px))] z-10 -mx-1 bg-surface px-1 py-2">
      <ul className="flex flex-wrap gap-2">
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
