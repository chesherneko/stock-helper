"use client";

import { useSyncExternalStore } from "react";

/** SSR 시에는 serverDefault 를 쓰고, 브라우저에서는 실제 matchMedia 결과를 구독합니다. */
export function useMediaQuery(query: string, serverDefault = true): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverDefault,
  );
}

/** SPEC 3.1: 900px 이상은 2단 분할 */
export const WIDE_QUERY = "(min-width: 900px)";
