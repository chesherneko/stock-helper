"use client";

import { useEffect, useRef } from "react";
import "./guides/maCrossGuide.css";
import "./guides/maOrderGuide.css";
import "./guides/srGuide.css";
import "./guides/bbGuide.css";
import "./guides/candleGuide.css";
import "./guides/maComboGuide.css";

export type HelpGuideKey = "ma-cross" | "ma-order" | "sr" | "bb" | "candle" | "ma-combo";

type Mount = (root: HTMLElement, opts: { onClose: () => void }) => () => void;

/** 가이드별 원본 코드(바닐라 JS + canvas)와 스타일 범위 클래스 */
const GUIDES: Record<HelpGuideKey, { scope: string; load: () => Promise<Mount> }> = {
  "ma-cross": { scope: "ma-guide", load: () => import("./guides/maCrossGuide").then((m) => m.mountMaCrossGuide) },
  "ma-order": { scope: "ma-order-guide", load: () => import("./guides/maOrderGuide").then((m) => m.mountMaOrderGuide) },
  sr: { scope: "sr-guide", load: () => import("./guides/srGuide").then((m) => m.mountSrGuide) },
  bb: { scope: "bb-guide", load: () => import("./guides/bbGuide").then((m) => m.mountBbGuide) },
  candle: { scope: "candle-guide", load: () => import("./guides/candleGuide").then((m) => m.mountCandleGuide) },
  "ma-combo": { scope: "ma-combo-guide", load: () => import("./guides/maComboGuide").then((m) => m.mountMaComboGuide) },
};

/**
 * 제미나이가 만든 6단계 그림 가이드.
 * 그림·문구는 원본 그대로 쓰고, 여기서는 붙이고 떼는 일만 한다.
 */
export function HelpGuide({ guide, onClose }: { guide: HelpGuideKey; onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let alive = true;
    let cleanup: (() => void) | undefined;
    GUIDES[guide].load().then((mount) => {
      if (!alive || !rootRef.current) return;
      cleanup = mount(rootRef.current, { onClose: () => closeRef.current() });
    });
    return () => {
      alive = false;
      cleanup?.();
    };
  }, [guide]);

  return <div ref={rootRef} className={`${GUIDES[guide].scope} w-full max-w-[540px]`} onClick={(e) => e.stopPropagation()} />;
}
