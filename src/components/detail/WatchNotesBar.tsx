"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown, NotebookPen } from "lucide-react";
import type { WatchlistItem } from "@/types";
import { WATCHLIST_MEMO_MAX } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { won } from "@/lib/format/money";

/** "12,345" ↔ 12345 */
function toInput(n: number | null): string {
  return n ? n.toLocaleString("ko-KR") : "";
}
function digitsOnly(v: string): string {
  return v.replace(/[^\d]/g, "").replace(/^0+/, "");
}
function withCommas(v: string): string {
  const d = digitsOnly(v);
  return d ? Number(d).toLocaleString("ko-KR") : "";
}
function toNumber(v: string): number | null {
  const d = digitsOnly(v);
  return d ? Number(d) : null;
}

/**
 * [Phase 6] 관심종목에 담긴 종목의 [내 기준선·메모] 입력 바 (접었다 펴기).
 * 목표가·손절가는 차트에 점선으로 겹쳐 보이고, 관심종목 목록에 도달 배지가 붙어요.
 */
export function WatchNotesBar({ item }: { item: WatchlistItem }) {
  const { saveWatchNotes, pendingCodes } = useApp();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(toInput(item.target_price));
  const [stop, setStop] = useState(toInput(item.stop_price));
  const [memo, setMemo] = useState(item.memo ?? "");
  const [error, setError] = useState<string | null>(null);

  // 서버에 저장된 값이 바뀌면(다른 종목 선택·저장 완료) 입력칸도 맞춤
  useEffect(() => {
    setTarget(toInput(item.target_price));
    setStop(toInput(item.stop_price));
    setMemo(item.memo ?? "");
    setError(null);
  }, [item.stock_code, item.target_price, item.stop_price, item.memo]);

  const pending = pendingCodes.has(item.stock_code);
  const t = toNumber(target);
  const s = toNumber(stop);
  const m = memo.trim();
  const dirty = t !== item.target_price || s !== item.stop_price || (m || null) !== (item.memo ?? null);
  const memoLen = [...memo].length;
  const hasAny = !!(item.target_price || item.stop_price || item.memo);

  const save = async () => {
    if (t && s && s >= t) {
      setError("손절가는 목표가보다 낮게 적어 주세요.");
      return;
    }
    if (memoLen > WATCHLIST_MEMO_MAX) {
      setError(`메모는 ${WATCHLIST_MEMO_MAX}자까지예요.`);
      return;
    }
    setError(null);
    await saveWatchNotes(item.stock_code, { target_price: t, stop_price: s, memo: m || null });
  };

  const summary = [
    item.target_price ? `목표 ${won(item.target_price)}` : null,
    item.stop_price ? `손절 ${won(item.stop_price)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="rounded-2xl border border-line">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={`${id}-body`}
        className="flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 py-2 text-left"
      >
        <NotebookPen className="size-5 shrink-0 text-muted" aria-hidden />
        <span className="shrink-0 font-semibold">내 기준선·메모</span>
        <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-muted tabular-nums">
          {hasAny ? summary || item.memo : "목표가·손절가를 적어 두면 차트에 선으로 보여요"}
        </span>
        <ChevronDown className={`size-5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div id={`${id}-body`} className="flex flex-col gap-3 border-t border-line px-4 py-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-up">🎯 목표가 (원)</span>
              <input
                inputMode="numeric"
                autoComplete="off"
                value={target}
                onChange={(e) => setTarget(withCommas(e.target.value))}
                placeholder="예: 80,000"
                className="min-h-12 rounded-xl border border-line bg-surface-2 px-3 text-base tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-down">⚠️ 손절가 (원)</span>
              <input
                inputMode="numeric"
                autoComplete="off"
                value={stop}
                onChange={(e) => setStop(withCommas(e.target.value))}
                placeholder="예: 70,000"
                className="min-h-12 rounded-xl border border-line bg-surface-2 px-3 text-base tabular-nums"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between text-sm font-semibold">
              한 줄 메모
              <span className={`font-normal tabular-nums ${memoLen > WATCHLIST_MEMO_MAX ? "text-up" : "text-muted"}`}>
                {memoLen}/{WATCHLIST_MEMO_MAX}
              </span>
            </span>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              maxLength={WATCHLIST_MEMO_MAX * 2}
              placeholder="예: 실적 발표 전까지 보유"
              className="min-h-12 rounded-xl border border-line bg-surface-2 px-3 text-base"
            />
          </label>
          {error && (
            <p role="alert" className="text-[0.9375rem] font-semibold text-up">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">칸을 비우고 저장하면 그 값은 지워져요.</p>
            <button
              type="button"
              onClick={() => void save()}
              disabled={pending || !dirty}
              className="min-h-12 rounded-xl bg-primary px-5 font-semibold text-on-primary hover:opacity-90 disabled:opacity-50"
            >
              {pending ? "저장 중…" : "저장"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
