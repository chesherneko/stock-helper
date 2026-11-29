"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

/**
 * 종목별 API 데이터 로더. 종목이 바뀌면 다시 불러오고, refresh() 는 force=true 로 강제 새로고침합니다.
 * 이전 종목 요청은 취소해 늦게 온 응답이 화면을 덮어쓰지 않게 합니다.
 */
export function useStockResource<T>(
  code: string,
  fetcher: (code: string, force: boolean, signal: AbortSignal) => Promise<T>,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const load = useCallback(
    async (force: boolean, silent = false) => {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      if (force || silent) setRefreshing(true);
      else {
        setLoading(true);
        setData(null);
      }
      setError(null);
      try {
        const result = await fetcherRef.current(code, force, ctrl.signal);
        if (!ctrl.signal.aborted) setData(result);
      } catch (e) {
        if (!ctrl.signal.aborted) {
          setError(e instanceof ApiError || e instanceof Error ? e.message : "불러오지 못했어요.");
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [code],
  );

  useEffect(() => {
    // 종목을 아직 고르지 않았으면(빈 코드) 요청하지 않음
    if (!code) {
      ctrlRef.current?.abort();
      setData(null);
      setLoading(false);
      return;
    }
    void load(false);
    return () => ctrlRef.current?.abort();
  }, [code, load]);

  const refresh = useCallback(() => load(true), [load]);
  const retry = useCallback(() => load(false), [load]);
  /** 보던 내용은 그대로 둔 채 다시 받기 (AI 자동 재시도용) */
  const reload = useCallback(() => load(false, true), [load]);
  return { data, error, loading, refreshing, refresh, retry, reload };
}

/** ISO → "11월 28일 오후 5:47" (한국 시간) */
export function formatKst(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** ISO → "12분 전" / "3시간 전" / "2일 전" */
export function timeAgo(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t) || t <= 0) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return "방금";
  if (min < 60) return `${min}분 전`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.round(h / 24)}일 전`;
}
