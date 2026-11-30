"use client";

import { useEffect, useState } from "react";
import type { StockQuote } from "@/types";
import { api } from "./api";

/** /api/stocks/quotes 한 번에 받을 수 있는 종목 수 */
const QUOTE_CHUNK = 15;

export interface QuotesState {
  /** 종목코드 → 시세 (받지 못한 종목은 null, 아직 안 받은 종목은 키 없음) */
  quotes: Record<string, StockQuote | null>;
  loading: boolean;
}

/**
 * [Phase 5] 현재가 로더. 종목 목록이 바뀔 때 한 번 받아 옵니다 (서버가 90초~2분 캐시).
 * 실패해도 화면은 그대로 두고 값만 비워 둡니다.
 * [Phase 6] refreshTick 이 바뀌면(장중 자동 갱신) 화면을 비우지 않고 조용히 다시 받습니다.
 */
export function useQuotes(codes: string[], refreshTick = 0): QuotesState {
  const key = [...new Set(codes)].sort().join(",");
  const [state, setState] = useState<QuotesState>({ quotes: {}, loading: false });

  useEffect(() => {
    if (!key) {
      setState({ quotes: {}, loading: false });
      return;
    }
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    // 서버는 한 번에 15종목까지 받으므로 나눠서 동시에 요청 (관심종목은 늘 1번)
    const all = key.split(",");
    const chunks: string[][] = [];
    for (let i = 0; i < all.length; i += QUOTE_CHUNK) chunks.push(all.slice(i, i + QUOTE_CHUNK));
    Promise.all(chunks.map((c) => api.getQuotes(c, ctrl.signal).catch(() => null)))
      .then((results) => {
        if (ctrl.signal.aborted) return;
        // 모두 실패하면 이전 값을 그대로 둠 (자동 갱신 실패로 화면이 비지 않게)
        if (results.every((r) => r === null)) {
          setState((s) => ({ ...s, loading: false }));
          return;
        }
        const quotes: Record<string, StockQuote | null> = {};
        for (const r of results) if (r) Object.assign(quotes, r.quotes);
        setState({ quotes, loading: false });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState((s) => ({ ...s, loading: false }));
      });
    return () => ctrl.abort();
  }, [key, refreshTick]);

  return state;
}
