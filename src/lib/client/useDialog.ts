"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * 팝업·서랍·아래 시트 공용 동작 (열려 있는 동안만):
 * - Esc 로 닫기 (onEscape)
 * - focusRef 가 있으면 열릴 때 그 상자에 초점
 * - lockScroll: 뒤 화면 스크롤 막기
 * - restoreFocus: 닫힐 때 원래 누르던 버튼으로 초점 되돌리기
 * - capture: 다른 팝업 위에 겹쳐 뜨는 창이면 true. Esc 를 먼저 받아 아래 창(예: 종목 서랍)까지 닫히지 않게 막음
 */
export function useDialog(
  open: boolean,
  onEscape: () => void,
  {
    focusRef,
    lockScroll = false,
    restoreFocus = false,
    capture = false,
  }: {
    focusRef?: RefObject<HTMLElement | null>;
    lockScroll?: boolean;
    restoreFocus?: boolean;
    capture?: boolean;
  } = {},
) {
  const escRef = useRef(onEscape);
  escRef.current = onEscape;

  useEffect(() => {
    if (!open) return;
    const prevFocus = restoreFocus ? (document.activeElement as HTMLElement | null) : null;
    const prevOverflow = document.body.style.overflow;
    if (lockScroll) document.body.style.overflow = "hidden";
    focusRef?.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (capture) e.stopPropagation();
      escRef.current();
    };
    window.addEventListener("keydown", onKey, capture);
    return () => {
      window.removeEventListener("keydown", onKey, capture);
      if (lockScroll) document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open, focusRef, lockScroll, restoreFocus, capture]);
}
