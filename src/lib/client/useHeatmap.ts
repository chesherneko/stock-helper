"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HeatmapMarketFilter, HeatmapResponse } from "@/types";
import { api } from "./api";

/**
 * /api/heatmap 로더. [시장 히트맵]과 [오늘 돈 몰리는 곳]이 같은 결과를 나눠 쓰도록
 * 브라우저 메모리에 1분 보관 → 탭을 오갈 때 다시 요청하지 않습니다.
 */
const CLIENT_TTL_MS = 60 * 1000;
const memo = new Map<HeatmapMarketFilter, { at: number; data: HeatmapResponse }>();

export function useHeatmap(market: HeatmapMarketFilter) {
  const [data, setData] = useState<HeatmapResponse | null>(() => memo.get(market)?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!memo.has(market));
  const [refreshing, setRefreshing] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (force: boolean) => {
      const hit = memo.get(market);
      if (!force && hit && Date.now() - hit.at < CLIENT_TTL_MS) {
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
        const res = await api.getHeatmap(market, force, ctrl.signal);
        if (ctrl.signal.aborted) return;
        memo.set(market, { at: Date.now(), data: res });
        setData(res);
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "시세를 불러오지 못했어요.");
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

  return {
    data,
    error,
    loading,
    refreshing,
    refresh: useCallback(() => load(true), [load]),
    retry: useCallback(() => load(false), [load]),
  };
}
