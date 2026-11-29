"use client";

import { marketLabel } from "@/types";

import { KeyRound, Search, X } from "lucide-react";
import { useApp } from "@/components/layout/AppProvider";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { QuoteCell } from "@/components/ui/QuoteCell";
import { useQuotes } from "@/lib/client/useQuotes";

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
    pendingCodes,
    openPinModal,
  } = useApp();
  const { quotes, loading: quotesLoading } = useQuotes(pinHash ? watchlist.map((w) => w.stock_code) : []);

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

      <ul className="flex flex-col gap-0.5 px-2">
        {watchlist.map((w) => {
          const isSel = selected?.stock_code === w.stock_code;
          const pending = pendingCodes.has(w.stock_code);
          return (
            <li
              key={w.stock_code}
              className={`group relative flex items-center gap-1 rounded-2xl transition-colors ${
                isSel ? "bg-surface-2" : "hover:bg-surface-2/70"
              } ${pending ? "opacity-50" : ""}`}
            >
              {isSel && <span className="absolute inset-y-3 left-0 w-1 rounded-full bg-ink" aria-hidden />}
              <button
                type="button"
                onClick={() => selectStock(w)}
                aria-current={isSel ? "true" : undefined}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3.5 rounded-2xl px-3 py-2.5 text-left"
              >
                <StockAvatar name={w.stock_name} sector={w.custom_sector} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[1.0625rem] font-semibold">{w.stock_name}</span>
                  <span className="block truncate text-sm text-muted">
                    <span className="tabular-nums">{w.stock_code}</span> ·{" "}
                    {marketLabel(w.market)} · {w.custom_sector}
                  </span>
                </span>
                <QuoteCell quote={quotes[w.stock_code]} loading={quotesLoading} />
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void removeFromWatchlist(w.stock_code)}
                aria-label={`${w.stock_name} 관심종목에서 빼기`}
                className="mr-1.5 flex min-h-12 shrink-0 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-muted transition-colors hover:bg-surface hover:text-up"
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
