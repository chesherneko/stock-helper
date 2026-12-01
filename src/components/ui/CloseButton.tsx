"use client";

import { X } from "lucide-react";

/** 팝업·시트·서랍 오른쪽 위 [X] 닫기 버튼 (48px 누름 영역) */
export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
    >
      <X className="size-6" aria-hidden />
    </button>
  );
}
