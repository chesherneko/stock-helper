"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";
import { cacheKeyOf, readResource, shareResource, writeResource } from "./resourceCache";

/** 중간 결과 내보내기 (예: AI 요약 전 목록). 화면에 먼저 그리고 loading 을 끝냅니다. */
export type EmitPartial<T> = (partial: T) => void;

export type StockFetcher<T> = (code: string, force: boolean, signal: AbortSignal, emit: EmitPartial<T>) => Promise<T>;

export interface ResourceCacheOptions {
  /** 캐시 구분 이름 (예: "issue") */
  kind: string;
  /** 이 시간 안에 받은 결과는 다시 묻지 않고 그대로 씀. 지나면 보여 주면서 뒤에서 새로 받음 */
  ttlMs: number;
}

/** 공유 요청은 한 화면이 사라져도 계속 진행 (다른 화면·미리 받기가 함께 기다릴 수 있음) */
const NEVER_ABORT = new AbortController().signal;

/**
 * 종목별 API 데이터 로더. 종목이 바뀌면 다시 불러오고, refresh() 는 force=true 로 강제 새로고침합니다.
 * 이전 종목 요청은 무시해 늦게 온 응답이 화면을 덮어쓰지 않게 합니다.
 * cache 를 주면 브라우저 메모리에 결과를 보관해 탭을 오가거나 같은 종목을 다시 눌러도 바로 보여 줍니다.
 */
export function useStockResource<T>(code: string, fetcher: StockFetcher<T>, cache?: ResourceCacheOptions) {
  const kind = cache?.kind;
  const ttlMs = cache?.ttlMs ?? 0;
  const initial = code && kind ? readResource<T>(cacheKeyOf(kind, code)) : null;
  const [data, setData] = useState<T | null>(initial?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initial);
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
      // 보던 내용을 둔 채 다시 받는 중이면 중간 결과로 바꿔 끼우지 않음
      const onPartial = (partial: T) => {
        if (ctrl.signal.aborted || force || silent) return;
        setData(partial);
        setLoading(false);
      };
      try {
        let result: T;
        if (kind && !force) {
          result = await shareResource<T>(
            cacheKeyOf(kind, code),
            (emit) => fetcherRef.current(code, false, NEVER_ABORT, emit),
            onPartial,
          );
        } else {
          result = await fetcherRef.current(code, force, ctrl.signal, onPartial);
          if (kind) writeResource(cacheKeyOf(kind, code), result);
        }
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
    [code, kind],
  );

  useEffect(() => {
    // 종목을 아직 고르지 않았으면(빈 코드) 요청하지 않음
    if (!code) {
      ctrlRef.current?.abort();
      setData(null);
      setLoading(false);
      return;
    }
    const hit = kind ? readResource<T>(cacheKeyOf(kind, code)) : null;
    if (hit) {
      // 받아 둔 결과를 바로 보여 주고, 오래됐으면 뒤에서 새로 받음
      ctrlRef.current?.abort();
      setData(hit.data);
      setError(null);
      setLoading(false);
      setRefreshing(false);
      if (Date.now() - hit.at >= ttlMs) void load(false, true);
    } else {
      void load(false);
    }
    return () => ctrlRef.current?.abort();
  }, [code, kind, ttlMs, load]);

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
