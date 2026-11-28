"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { StockSearchItem } from "@/types";
import { api } from "@/lib/client/api";
import { MarketBadge } from "@/components/ui/Badge";
import { useApp } from "./AppProvider";

/** 종목명/종목코드 자동완성 검색 (200ms 디바운스, 키보드 ↑↓ Enter Esc 지원) */
export function SearchBox() {
  const { selectStock, isInWatchlist, addToWatchlist, removeFromWatchlist, pendingCodes } = useApp();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<StockSearchItem[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setItems([]);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.search(term, ctrl.signal);
        setItems(res.items);
        setActive(res.items.length ? 0 : -1);
        setError(null);
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "검색 실패");
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const choose = (s: StockSearchItem) => {
    selectStock(s);
    setOpen(false);
    setQ("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open && items[active]) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showList = open && q.trim().length > 0;

  return (
    <div ref={wrapRef} className="relative w-full">
      <label htmlFor={`${listId}-input`} className="sr-only">
        종목 검색
      </label>
      <div className="flex min-h-12 items-center rounded-xl border-2 border-line bg-surface px-3 focus-within:border-accent">
        <span aria-hidden className="mr-2 text-lg">
          🔍
        </span>
        <input
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
          placeholder="종목명 또는 코드 (예: 삼성, 005930)"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-11 w-full bg-transparent text-base outline-none placeholder:text-muted focus-visible:outline-none"
          autoComplete="off"
        />
        {loading && <span className="ml-2 text-sm text-muted">찾는 중…</span>}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-[60vh] overflow-y-auto rounded-xl border-2 border-line bg-surface shadow-xl"
        >
          {error && <li className="p-4 text-base text-up">{error}</li>}
          {!error && !loading && items.length === 0 && (
            <li className="p-4 text-base text-muted">
              &lsquo;{q.trim()}&rsquo;에 맞는 종목이 없습니다.
            </li>
          )}
          {items.map((s, i) => {
            const inList = isInWatchlist(s.stock_code);
            const pending = pendingCodes.has(s.stock_code);
            return (
              <li
                key={s.stock_code}
                id={`${listId}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-14 items-center gap-2 border-b border-line px-3 last:border-b-0 ${
                  i === active ? "bg-surface-2" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => choose(s)}
                  className="flex min-h-12 flex-1 items-center gap-2 text-left"
                >
                  <span className="text-base font-bold">{s.stock_name}</span>
                  <span className="text-sm tabular-nums text-muted">{s.stock_code}</span>
                  <MarketBadge market={s.market} />
                  <span className="hidden text-sm text-muted sm:inline">{s.custom_sector}</span>
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    inList ? void removeFromWatchlist(s.stock_code) : void addToWatchlist(s)
                  }
                  aria-label={inList ? `${s.stock_name} 관심종목에서 빼기` : `${s.stock_name} 관심종목에 담기`}
                  className={`min-h-12 shrink-0 rounded-lg border-2 px-3 text-sm font-bold disabled:opacity-50 ${
                    inList
                      ? "border-yellow-500 bg-yellow-50 text-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-200"
                      : "border-line hover:border-accent"
                  }`}
                >
                  {inList ? "⭐ 담김 (빼기)" : "☆ 관심 담기"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
