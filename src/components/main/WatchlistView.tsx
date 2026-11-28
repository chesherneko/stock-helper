"use client";

import { useApp } from "@/components/layout/AppProvider";
import { MarketBadge } from "@/components/ui/Badge";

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

  if (!pinHash) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6 text-center">
        <p className="mb-4 text-lg">관심종목을 보려면 PIN 4자리를 먼저 입력해 주세요.</p>
        <button
          type="button"
          onClick={openPinModal}
          className="min-h-12 rounded-xl bg-accent px-5 text-lg font-bold text-white dark:text-black"
        >
          🔐 PIN 입력
        </button>
      </div>
    );
  }

  return (
    <section aria-label="내 관심종목" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-base text-muted">
          담은 종목{" "}
          <strong className="text-ink tabular-nums">
            {watchlist.length} / {watchlistMax}
          </strong>
        </p>
        <p className="text-sm text-muted">위 검색창에서 ☆ 관심 담기를 누르세요</p>
      </div>

      {watchlistError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border-2 border-up bg-red-50 p-3 text-base dark:bg-red-950/30">
          <span>⚠️ {watchlistError}</span>
          <button
            type="button"
            onClick={() => void refreshWatchlist()}
            className="min-h-12 shrink-0 rounded-lg border-2 border-line bg-surface px-3 font-bold"
          >
            다시 시도
          </button>
        </div>
      )}

      {watchlistLoading && watchlist.length === 0 && (
        <p className="p-6 text-center text-base text-muted">불러오는 중…</p>
      )}

      {!watchlistLoading && !watchlistError && watchlist.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-line p-8 text-center">
          <p className="mb-2 text-xl font-bold">아직 담은 종목이 없어요</p>
          <p className="text-base text-muted">
            맨 위 🔍 검색창에 종목 이름(예: 삼성전자)을 입력하고
            <br />
            <strong>☆ 관심 담기</strong>를 눌러 주세요. 최대 {watchlistMax}개까지 담을 수 있습니다.
          </p>
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {watchlist.map((w) => {
          const isSel = selected?.stock_code === w.stock_code;
          const pending = pendingCodes.has(w.stock_code);
          return (
            <li
              key={w.stock_code}
              className={`flex items-stretch gap-2 rounded-xl border-2 bg-surface transition-colors ${
                isSel ? "border-accent" : "border-line"
              } ${pending ? "opacity-60" : ""}`}
            >
              <button
                type="button"
                onClick={() => selectStock(w)}
                aria-current={isSel ? "true" : undefined}
                className="flex min-h-16 flex-1 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left"
              >
                <span className="text-lg font-bold">{w.stock_name}</span>
                <span className="text-sm tabular-nums text-muted">{w.stock_code}</span>
                <MarketBadge market={w.market} />
                <span className="text-sm text-muted">{w.custom_sector}</span>
                <span className="ml-auto text-sm text-muted">시세는 Phase 3에서 표시</span>
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void removeFromWatchlist(w.stock_code)}
                aria-label={`${w.stock_name} 관심종목에서 빼기`}
                className="min-h-12 shrink-0 rounded-r-xl border-l border-line px-4 text-base font-bold text-muted hover:bg-surface-2 hover:text-up"
              >
                ✕ 빼기
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
