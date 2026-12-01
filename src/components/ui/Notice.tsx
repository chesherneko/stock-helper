"use client";

import type { ReactNode } from "react";
import { AlertCircle, Info, RefreshCw } from "lucide-react";
import type { AutoRetryState } from "@/lib/client/useAutoRetry";

/**
 * 공용 안내 상자 모음: 오류·빈 목록·안내 문구·AI 표시.
 * 종목 상세·메인 탭·레이더 어디서든 같은 모양으로 씁니다.
 */

/** 오류 문구 + [다시 시도] */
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

/** 키 누락·일시 오류 등 서버가 보낸 한국어 안내 목록 */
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

/** 목록이 비었을 때 */
export function EmptyBox({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-surface-2 p-5 text-base leading-relaxed text-muted">{children}</p>;
}

/** 목록 위 한두 줄 설명 */
export function HintLine({ children }: { children: ReactNode }) {
  return <p className="text-[0.9375rem] leading-relaxed text-muted break-keep">{children}</p>;
}

/** AI 자동 재시도 진행 안내 (기다리는 중 / 다시 시도하는 중 / 다 실패) — useAutoRetry 와 짝 */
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

/** 작은 회색 꼬리표: [AI], [AI 요약], [기본 정리] 등 */
export function MiniTag({ children, className = "text-muted" }: { children: ReactNode; className?: string }) {
  return <span className={`rounded-md bg-surface-3 px-1.5 py-0.5 text-xs font-semibold ${className}`}>{children}</span>;
}

/** AI 가 쓴 글인지, 코드가 만든 기본 정리인지 */
export function SourceTag({ ai }: { ai: boolean }) {
  return <MiniTag>{ai ? "AI 요약" : "기본 정리"}</MiniTag>;
}

/** 문장 끝에 붙는 [AI] 꼬리표 */
export function AiMark() {
  return <MiniTag className="ml-1.5 align-middle">AI</MiniTag>;
}
