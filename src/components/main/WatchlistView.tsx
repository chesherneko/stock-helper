"use client";

import { marketLabel } from "@/types";

import { useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, KeyRound, Search, X } from "lucide-react";
import { useApp } from "@/components/layout/AppProvider";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { QuoteCell } from "@/components/ui/QuoteCell";
import { useQuotes } from "@/lib/client/useQuotes";
import { checkTargets, describeStop, describeTarget } from "@/lib/analysis/priceTargets";

export function WatchlistView() {
  const {
    pinHash,
    watchlist,
    watchlistMax,
    watchlistLoading,
    watchlistError,
    refreshWatchlist,
    selected,
    selectStock,
    removeFromWatchlist,
    moveInWatchlist,
    pendingCodes,
    openPinModal,
    autoRefreshTick,
    reorderWatchlist,
  } = useApp();
  const { quotes, loading: quotesLoading } = useQuotes(
    pinHash ? watchlist.map((w) => w.stock_code) : [],
    autoRefreshTick,
  );

  // ── [Phase 6] 끌어다 놓기로 순서 바꾸기 (마우스·손가락 모두: 왼쪽 손잡이를 잡고 위아래로) ──
  //    잡은 칸은 손가락을 따라 떠다니고, 나머지 칸이 비켜나며 놓을 자리가 점선 칸으로 비워짐
  const listRef = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{
    code: string;
    from: number;
    to: number;
    startY: number;
    dy: number;
    /** 잡는 순간의 각 칸 위치·높이 (목록 기준, 움직이는 동안 고정) */
    tops: number[];
    heights: number[];
    gap: number;
  } | null>(null);

  const onGripDown = (e: React.PointerEvent<HTMLElement>, code: string) => {
    if (e.button !== 0 || !listRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rows = [...listRef.current.querySelectorAll<HTMLElement>(":scope > li[data-code]")];
    const from = rows.findIndex((el) => el.dataset.code === code);
    if (from < 0) return;
    const tops = rows.map((el) => el.offsetTop);
    const heights = rows.map((el) => el.offsetHeight);
    const gap = rows.length > 1 ? tops[1] - tops[0] - heights[0] : 0;
    setDrag({ code, from, to: from, startY: e.clientY, dy: 0, tops, heights, gap });
  };
  const onGripMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    // 잡은 칸의 가운데가 다른 칸의 가운데를 넘으면 그 자리로
    const center = drag.tops[drag.from] + drag.heights[drag.from] / 2 + dy;
    let to = 0;
    drag.tops.forEach((t, i) => {
      if (i !== drag.from && t + drag.heights[i] / 2 < center) to++;
    });
    setDrag({ ...drag, dy, to });
  };
  const onGripUp = () => {
    if (!drag) return;
    const { from, to } = drag;
    setDrag(null);
    if (from === to) return;
    const order = watchlist.map((w) => w.stock_code);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    void reorderWatchlist(order);
  };

  /** 끄는 동안 각 칸을 얼마나 밀어낼지(px) */
  const shiftOf = (i: number): number => {
    if (!drag || i === drag.from) return 0;
    const step = drag.heights[drag.from] + drag.gap;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -step;
    if (drag.from > drag.to && i >= drag.to && i < drag.from) return step;
    return 0;
  };
  /** 비워 둔 자리(점선 칸)의 위치 */
  const slotTop = drag
    ? drag.to <= drag.from
      ? drag.tops[drag.to]
      : drag.tops[drag.to] + drag.heights[drag.to] - drag.heights[drag.from]
    : 0;

  const shown = watchlist;

  if (!pinHash) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 py-14 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-surface-2">
          <KeyRound className="size-7 text-muted" aria-hidden />
        </span>
        <p className="text-lg font-semibold">PIN 4자리를 먼저 입력해 주세요</p>
        <button
          type="button"
          onClick={openPinModal}
          className="min-h-12 rounded-2xl bg-primary px-6 text-base font-semibold text-on-primary"
        >
          PIN 입력하기
        </button>
      </div>
    );
  }

  const pct = Math.min(100, (watchlist.length / watchlistMax) * 100);

  return (
    <section aria-label="내 관심종목" className="flex flex-col">
      <div className="flex items-center justify-between gap-4 px-5 pb-3 pt-1">
        <div className="flex items-baseline gap-2">
          <h2 className="text-lg font-bold">내 관심종목</h2>
          <span className="text-base text-muted tabular-nums">
            {watchlist.length}/{watchlistMax}
          </span>
        </div>
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full rounded-full bg-ink/70 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {watchlistError && (
        <div
          role="alert"
          className="mx-3 mb-3 flex items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-base text-red-800 dark:bg-red-500/10 dark:text-red-200"
        >
          <span>{watchlistError}</span>
          <button
            type="button"
            onClick={() => void refreshWatchlist()}
            className="min-h-12 shrink-0 rounded-xl bg-surface px-4 font-semibold text-ink shadow-card"
          >
            다시 시도
          </button>
        </div>
      )}

      {watchlistLoading && watchlist.length === 0 && (
        <div className="space-y-2 px-3" aria-label="불러오는 중">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl px-3 py-3">
              <div className="skeleton size-11 rounded-2xl" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-4 w-32" />
                <div className="skeleton h-3 w-48" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!watchlistLoading && !watchlistError && watchlist.length === 0 && (
        <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-surface-2">
            <Search className="size-7 text-muted" aria-hidden />
          </span>
          <p className="text-lg font-semibold">아직 담은 종목이 없어요</p>
          <p className="max-w-sm text-base leading-relaxed text-muted">
            위 검색창에 종목 이름(예: 삼성전자)을 입력하고 <strong className="text-ink">관심 담기</strong>를
            누르세요. 최대 {watchlistMax}개까지 담을 수 있어요.
          </p>
        </div>
      )}

      {watchlist.length > 1 && (
        <p className="px-5 pb-1 text-sm text-muted">
          왼쪽 <GripVertical className="inline size-4 align-[-3px]" aria-label="손잡이" /> 를 잡고 위아래로 끌거나
          ▲▼ 버튼으로 순서를 바꿀 수 있어요.
        </p>
      )}

      <ul ref={listRef} className={`relative flex flex-col gap-0.5 px-2 ${drag ? "select-none" : ""}`}>
        {drag && (
          <li
            aria-hidden
            className="pointer-events-none absolute inset-x-2 rounded-2xl border-2 border-dashed border-ink/25 bg-surface-2/60 transition-[top] duration-150"
            style={{ top: slotTop, height: drag.heights[drag.from] }}
          />
        )}
        {shown.map((w, i) => {
          const isSel = selected?.stock_code === w.stock_code;
          const pending = pendingCodes.has(w.stock_code);
          const dragging = drag?.code === w.stock_code;
          const q = quotes[w.stock_code];
          const check = checkTargets(q?.price, w.target_price, w.stop_price);
          const targetText = describeTarget(check);
          const stopText = describeStop(check);
          return (
            <li
              key={w.stock_code}
              data-code={w.stock_code}
              className={`group relative flex items-center gap-0.5 rounded-2xl ${
                dragging
                  ? "z-20 bg-surface shadow-pop ring-2 ring-ink/20"
                  : drag
                    ? `z-10 transition-transform duration-150 ${isSel ? "bg-surface-2" : "bg-surface"}`
                    : `transition-colors ${isSel ? "bg-surface-2" : "hover:bg-surface-2/70"}`
              } ${pending ? "opacity-50" : ""}`}
              style={
                drag
                  ? { transform: `translateY(${dragging ? drag.dy : shiftOf(i)}px)${dragging ? " scale(1.02)" : ""}` }
                  : undefined
              }
            >
              {isSel && !dragging && <span className="absolute inset-y-3 left-0 w-1 rounded-full bg-ink" aria-hidden />}
              <span
                role="button"
                tabIndex={-1}
                aria-label={`${w.stock_name} 끌어서 순서 바꾸기`}
                title="잡고 위아래로 끌면 순서가 바뀌어요"
                onPointerDown={(e) => onGripDown(e, w.stock_code)}
                onPointerMove={onGripMove}
                onPointerUp={onGripUp}
                onPointerCancel={() => setDrag(null)}
                className={`ml-1 flex min-h-12 w-7 shrink-0 touch-none select-none items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink ${
                  dragging ? "cursor-grabbing text-ink" : "cursor-grab"
                }`}
              >
                <GripVertical className="size-5" aria-hidden />
              </span>
              <button
                type="button"
                onClick={() => selectStock(w)}
                aria-current={isSel ? "true" : undefined}
                className="flex min-h-[4.5rem] min-w-0 flex-1 items-center gap-3.5 rounded-2xl py-3 pl-1 pr-2 text-left"
              >
                <StockAvatar name={w.stock_name} sector={w.custom_sector} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[1.1875rem] font-semibold">{w.stock_name}</span>
                  <span className="block truncate text-[0.9375rem] text-muted">
                    <span className="tabular-nums">{w.stock_code}</span> ·{" "}
                    {marketLabel(w.market)} · {w.custom_sector}
                  </span>
                  {(targetText || stopText) && (
                    <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                      {/* 도달·이탈하면 진한 배지, 아직이면 남은 거리를 흐린 글씨로 */}
                      {targetText &&
                        (check.targetHit ? (
                          <span className="rounded-md bg-red-50 px-2 py-0.5 text-[0.9375rem] font-bold text-up dark:bg-red-500/15">
                            🎯 목표가 도달
                          </span>
                        ) : (
                          <span className="text-[0.9375rem] text-muted">🎯 목표가까지 {Math.abs(check.targetGapPct ?? 0).toFixed(1)}% 남음</span>
                        ))}
                      {stopText &&
                        (check.stopHit ? (
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[0.9375rem] font-bold text-down dark:bg-blue-500/15">
                            ⚠️ 손절선 이탈
                          </span>
                        ) : (
                          <span className="text-[0.9375rem] text-muted">⚠️ 손절가까지 {Math.abs(check.stopGapPct ?? 0).toFixed(1)}% 남음</span>
                        ))}
                    </span>
                  )}
                  {w.memo && (
                    <span className="mt-0.5 block truncate text-base text-ink/85" title={w.memo}>
                      <span aria-hidden>📝 </span>
                      <span className="sr-only">메모: </span>
                      {w.memo}
                    </span>
                  )}
                </span>
                <QuoteCell quote={q} loading={quotesLoading} />
              </button>
              <span className="flex shrink-0 flex-col">
                <button
                  type="button"
                  disabled={pending || i === 0}
                  onClick={() => void moveInWatchlist(w.stock_code, "up")}
                  aria-label={`${w.stock_name} 위로 올리기`}
                  className="flex h-8 w-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-30"
                >
                  <ChevronUp className="size-5" aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={pending || i === shown.length - 1}
                  onClick={() => void moveInWatchlist(w.stock_code, "down")}
                  aria-label={`${w.stock_name} 아래로 내리기`}
                  className="flex h-8 w-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-30"
                >
                  <ChevronDown className="size-5" aria-hidden />
                </button>
              </span>
              <button
                type="button"
                disabled={pending}
                onClick={() => void removeFromWatchlist(w.stock_code)}
                aria-label={`${w.stock_name} 관심종목에서 빼기`}
                className="mr-1.5 flex min-h-12 shrink-0 items-center gap-1 rounded-xl px-3 text-[0.9375rem] font-semibold text-muted transition-colors hover:bg-surface hover:text-up"
              >
                <X className="size-4" aria-hidden />
                빼기
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
