"use client";

import { useEffect, useRef, useState } from "react";

/**
 * AI 일시 오류(503 과부하·분당 한도) 자동 재시도.
 * needed 가 true 인 동안 15초 → 45초 뒤 두 번까지만 run() 을 다시 부릅니다 (사용량 보호).
 * resetKey(종목·기사 주소)가 바뀌거나 성공하면 횟수를 처음부터 셉니다.
 */
export const AUTO_RETRY_DELAYS = [15_000, 45_000];

export interface AutoRetryState {
  /** 이미 다시 시도한 횟수 */
  attempt: number;
  max: number;
  /** 다음 자동 재시도를 기다리는 중 */
  waiting: boolean;
  /** 다음 재시도까지 남은 초 (기다리는 중일 때만) */
  delaySec: number;
  /** 자동 재시도를 다 썼는데도 실패 */
  exhausted: boolean;
}

export function useAutoRetry(needed: boolean, run: () => void, resetKey: string): AutoRetryState {
  const [attempt, setAttempt] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    setAttempt(0);
  }, [resetKey]);

  useEffect(() => {
    if (!needed) {
      setAttempt(0);
      setWaiting(false);
      return;
    }
    if (attempt >= AUTO_RETRY_DELAYS.length) {
      setWaiting(false);
      return;
    }
    setWaiting(true);
    const t = setTimeout(() => {
      setWaiting(false);
      setAttempt((a) => a + 1);
      runRef.current();
    }, AUTO_RETRY_DELAYS[attempt]);
    return () => clearTimeout(t);
  }, [needed, attempt, resetKey]);

  const max = AUTO_RETRY_DELAYS.length;
  return {
    attempt,
    max,
    waiting: needed && waiting,
    delaySec: Math.round((AUTO_RETRY_DELAYS[Math.min(attempt, max - 1)] ?? 0) / 1000),
    exhausted: needed && attempt >= max,
  };
}
