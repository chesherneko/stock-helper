"use client";

/**
 * 브라우저 메모리 캐시 (탭을 닫거나 새로고침하면 사라짐).
 * 종목·자료별로 마지막 결과를 보관해 탭을 오가거나 같은 종목을 다시 눌러도 바로 보여 주고,
 * 미리 받기(prefetch) 중인 요청이 있으면 새로 부르지 않고 그 결과를 함께 기다립니다.
 */

interface Entry {
  data: unknown;
  at: number;
}

const MAX_ENTRIES = 60;
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

export function cacheKeyOf(kind: string, code: string): string {
  return `${kind}:${code}`;
}

export function readResource<T>(key: string): { data: T; at: number } | null {
  const e = store.get(key);
  return e ? { data: e.data as T, at: e.at } : null;
}

export function writeResource(key: string, data: unknown): void {
  store.delete(key);
  store.set(key, { data, at: Date.now() });
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value!);
}

const partials = new Map<string, unknown>();
const listeners = new Map<string, Set<(data: unknown) => void>>();

/**
 * 같은 키 요청을 하나로 묶어 실행하고, 성공하면 캐시에 넣음.
 * run 이 emit 으로 중간 결과(예: AI 요약 전 목록)를 내보내면, 이 요청을 기다리는 모두에게 전달합니다.
 * 이미 진행 중인 요청에 합류하면 그때까지 나온 중간 결과를 바로 받습니다.
 */
export function shareResource<T>(
  key: string,
  run: (emit: (partial: T) => void) => Promise<T>,
  onPartial?: (partial: T) => void,
): Promise<T> {
  if (onPartial) {
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(onPartial as (d: unknown) => void);
  }
  const cur = inflight.get(key) as Promise<T> | undefined;
  if (cur) {
    if (onPartial && partials.has(key)) onPartial(partials.get(key) as T);
    return cur;
  }
  const emit = (partial: T) => {
    partials.set(key, partial);
    listeners.get(key)?.forEach((l) => l(partial));
  };
  const job = run(emit)
    .then((data) => {
      writeResource(key, data);
      return data;
    })
    .finally(() => {
      inflight.delete(key);
      partials.delete(key);
      listeners.delete(key);
    });
  inflight.set(key, job);
  return job;
}

/** 아직 신선한 결과가 없을 때만 뒤에서 미리 받아 둠 (실패는 조용히 무시) */
export function prefetchResource<T>(key: string, ttlMs: number, run: () => Promise<T>): void {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return;
  if (inflight.has(key)) return;
  shareResource(key, () => run()).catch(() => {});
}
