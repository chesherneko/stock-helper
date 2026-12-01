"use client";

import { useRef } from "react";
import { createPortal } from "react-dom";
import { useDialog } from "@/lib/client/useDialog";
import { CloseButton } from "@/components/ui/CloseButton";
import { NewsReader, type NewsArticleRef } from "./NewsReader";

/**
 * 기사 본문 시트 (공용): 기사 목록 어디서든 항목을 누르면 이 시트를 엽니다.
 * - 쓰는 곳: [공시·테마 레이더 › 키워드 뉴스], [종목 상세 › 뉴스·공시 › 뉴스]
 * - 아래에서 올라오는 카드로 보여 주고 카드 밖은 흐리게 가림.
 *   바깥을 누르거나 [X]·Esc 로 닫으면 보던 목록 위치가 그대로 남습니다.
 *
 * 쓰는 법: const [reading, setReading] = useState<NewsArticleRef | null>(null);
 *          <NewsReaderSheet news={reading} onClose={() => setReading(null)} />
 */
export function NewsReaderSheet({ news, onClose }: { news: NewsArticleRef | null; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  // 종목 서랍 위에 겹쳐 뜰 수 있으므로 Esc 는 이 시트만 닫음 (capture)
  useDialog(!!news, onClose, { focusRef: panelRef, lockScroll: true, restoreFocus: true, capture: true });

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
          <CloseButton label="기사 닫기" onClick={onClose} />
        </div>
        {/* 다른 기사로 바뀌면 key 가 바뀌어 맨 위부터 다시 그림 */}
        <div key={news.url} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 pt-4">
          <NewsReader news={news} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
