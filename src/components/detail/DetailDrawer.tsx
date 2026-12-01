"use client";

import { useRef } from "react";
import { useDialog } from "@/lib/client/useDialog";
import { DetailPanel } from "./DetailPanel";

/** 900px 미만: 오른쪽에서 밀려 나오는 상세 서랍 */
export function DetailDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);

  useDialog(open, onClose, { focusRef: panelRef, lockScroll: true });

  return (
    <div className={`fixed inset-0 z-40 ${open ? "" : "pointer-events-none"}`} inert={!open}>
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="종목 상세"
        tabIndex={-1}
        className={`absolute right-0 top-0 flex h-full w-[min(94vw,600px)] flex-col overflow-y-auto rounded-l-3xl bg-surface p-5 outline-none [--detail-pad:1.25rem] transition-transform duration-300 ease-out ${
          open ? "translate-x-0 shadow-pop" : "translate-x-full"
        }`}
      >
        <DetailPanel onClose={onClose} />
      </div>
    </div>
  );
}
