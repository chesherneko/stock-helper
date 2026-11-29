"use client";

import { useEffect, useState } from "react";
import type { StockQuote } from "@/types";
import { api } from "./api";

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
    api
      .getQuotes(key.split(","), ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setState({ quotes: res.quotes, loading: false });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState((s) => ({ ...s, loading: false }));
      });
    return () => ctrl.abort();
  }, [key, refreshTick]);

  return state;
}
