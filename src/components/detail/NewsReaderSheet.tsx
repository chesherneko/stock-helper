"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { NewsLink } from "@/types";
import { NewsReader } from "./NewsReader";

/**
 * 기사 본문을 아래에서 올라오는 카드로 보여 줌. 카드 밖은 흐리게 가리고,
 * 바깥을 누르거나 [닫기]·Esc 로 닫으면 보던 목록 위치가 그대로 남습니다.
 */
export function NewsReaderSheet({ news, onClose }: { news: NewsLink | null; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const open = !!news;

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  // 다른 기사로 바뀌면 맨 위부터
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [news?.url]);

  if (!news || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-sm sm:p-4 sm:pb-0"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="기사 본문"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="sheet-up flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-surface text-ink shadow-pop outline-none"
      >
        <span aria-hidden className="mx-auto mt-2.5 h-1.5 w-12 shrink-0 rounded-full bg-surface-3" />
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 pb-1 pt-1">
          <p className="flex-1 text-base font-semibold text-muted">기사 본문</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="기사 닫기"
            className="flex min-h-12 min-w-12 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 pt-4">
          <NewsReader key={news.url} news={news} onBack={onClose} inSheet />
        </div>
      </div>
    </div>,
    document.body,
  );
}
