"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MarketScope, MarketSnapshotResponse } from "@/types";
import { api } from "./api";

/**
 * /api/market 로더 ([오늘 돈 몰리는 곳]). 시장(전체·코스피·코스닥)별 결과를
 * 브라우저 메모리에 1분 보관 → 탭을 오갈 때 다시 요청하지 않습니다.
 */
const CLIENT_TTL_MS = 60 * 1000;
const memo = new Map<MarketScope, { at: number; data: MarketSnapshotResponse }>();

export function useMarketSnapshot(market: MarketScope, refreshTick = 0) {
  const [data, setData] = useState<MarketSnapshotResponse | null>(() => memo.get(market)?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!memo.has(market));
  const [refreshing, setRefreshing] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (force: boolean, silent = false) => {
      const hit = memo.get(market);
      // 자동 갱신(silent)은 브라우저 1분 보관을 건너뛰고 서버(2분 캐시)에 다시 물어봄
      if (!force && !silent && hit && Date.now() - hit.at < CLIENT_TTL_MS) {
        setData(hit.data);
        setError(null);
        setLoading(false);
        return;
      }
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      if (force || hit) setRefreshing(true);
      else setLoading(true);
      if (hit) setData(hit.data);
      else if (!force) setData(null);
      setError(null);
      try {
        const res = await api.getMarketSnapshot(market, force, ctrl.signal);
        if (ctrl.signal.aborted) return;
        memo.set(market, { at: Date.now(), data: res });
        setData(res);
      } catch (e) {
        // 자동 갱신(silent) 실패는 보던 화면을 그대로 두고 다음 주기에 다시 시도
        if (!ctrl.signal.aborted && !(silent && hit)) {
          setError(e instanceof Error ? e.message : "시세를 불러오지 못했어요.");
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [market],
  );

  useEffect(() => {
    void load(false);
    return () => ctrlRef.current?.abort();
  }, [load]);

  // [Phase 6] 장중 자동 갱신: tick 이 오를 때마다 조용히 다시 받음 (서버는 2분 캐시라 외부 요청이 늘지 않음)
  const lastTick = useRef(refreshTick);
  useEffect(() => {
    if (refreshTick === lastTick.current) return;
    lastTick.current = refreshTick;
    void load(false, true);
  }, [refreshTick, load]);

  return {
    data,
    error,
    loading,
    refreshing,
    refresh: useCallback(() => load(true), [load]),
    retry: useCallback(() => load(false), [load]),
  };
}
