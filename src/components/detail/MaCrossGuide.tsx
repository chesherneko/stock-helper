"use client";

import { useEffect, useRef } from "react";
import "./guides/maCrossGuide.css";

/**
 * 골든·데드크로스 6단계 그림 가이드.
 * 그림·문구는 원본(바닐라 JS + canvas)을 그대로 쓰고, 여기서는 붙이고 떼는 일만 한다.
 */
export function MaCrossGuide({ onClose }: { onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let alive = true;
    let cleanup: (() => void) | undefined;
    import("./guides/maCrossGuide").then(({ mountMaCrossGuide }) => {
      if (!alive || !rootRef.current) return;
      cleanup = mountMaCrossGuide(rootRef.current, { onClose: () => closeRef.current() });
    });
    return () => {
      alive = false;
      cleanup?.();
    };
  }, []);

  return <div ref={rootRef} className="ma-guide w-full max-w-[540px]" onClick={(e) => e.stopPropagation()} />;
}
