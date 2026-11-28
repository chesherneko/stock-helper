"use client";

import { useMemo } from "react";
import { useApp } from "@/components/layout/AppProvider";

/** ECharts·Lightweight Charts 에 넘길 현재 테마 (다크모드·큰 글씨 전환 시 즉시 바뀜) */
export interface ChartTheme {
  dark: boolean;
  bg: string;
  surface2: string;
  surface3: string;
  ink: string;
  muted: string;
  line: string;
  /** html 기본 글자 크기(px): 16 또는 큰 글씨 19 */
  fontSize: number;
  fontFamily: string;
}

const FALLBACK: ChartTheme = {
  dark: false,
  bg: "#ffffff",
  surface2: "#f2f4f6",
  surface3: "#e9ecef",
  ink: "#191f28",
  muted: "#6b7684",
  line: "#e5e8eb",
  fontSize: 16,
  fontFamily: "Pretendard Variable, Pretendard, system-ui, sans-serif",
};

export function readChartTheme(): ChartTheme {
  if (typeof document === "undefined") return FALLBACK;
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  return {
    dark: root.classList.contains("dark"),
    bg: v("--app-surface", FALLBACK.bg),
    surface2: v("--app-surface-2", FALLBACK.surface2),
    surface3: v("--app-surface-3", FALLBACK.surface3),
    ink: v("--app-ink", FALLBACK.ink),
    muted: v("--app-muted", FALLBACK.muted),
    line: v("--app-line", FALLBACK.line),
    fontSize: parseFloat(cs.fontSize) || 16,
    fontFamily: getComputedStyle(document.body).fontFamily || FALLBACK.fontFamily,
  };
}

/** AppProvider 의 dark·largeText 토글은 <html> 클래스를 먼저 바꾼 뒤 상태를 바꾸므로, 렌더 시점에 읽으면 최신 값 */
export function useChartTheme(): ChartTheme {
  const { dark, largeText, hydrated } = useApp();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => readChartTheme(), [dark, largeText, hydrated]);
}
