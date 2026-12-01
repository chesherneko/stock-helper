"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, Wrench } from "lucide-react";
import type { ReleaseNote } from "@/types";
import { api } from "@/lib/client/api";
import { useDialog } from "@/lib/client/useDialog";
import { STORAGE_KEYS, readStorage, writeStorage } from "@/lib/client/storage";
import { monthDay } from "@/lib/format/date";
import { CloseButton } from "@/components/ui/CloseButton";
import { useApp } from "./AppProvider";

/**
 * [새 기능 공지] 그날 처음 들어왔을 때 "새로 추가된 기능"을 한 번 띄우는 창.
 * - 매일 08:00 KST 에 만든 공지(/api/notices, 최근 7일) 가운데 이 기기에서 아직 안 본 것만 보여 줌
 *   (하루 이틀 안 들어오셨으면 안 본 날 것을 모아서 한 번에)
 * - 닫으면 가장 최근 공지 날짜를 기기에 기억 → 다시 뜨지 않음
 * - 새 기능이 없던 날은 공지가 없으니 아무것도 뜨지 않음
 * - PIN 창이 떠 있으면 그 창을 닫은 뒤에 띄움
 */
export function WhatsNewModal() {
  const { hydrated, pinModalOpen } = useApp();
  const [notes, setNotes] = useState<ReleaseNote[]>([]);
  const fetched = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!hydrated || fetched.current) return;
    fetched.current = true; // 한 번만 받음 (개발 모드 이중 실행에도 결과를 버리지 않도록 중단하지 않음)
    api
      .getNotices()
      .then((res) => {
        const seen = readStorage(STORAGE_KEYS.noticeSeen) ?? "";
        setNotes(res.notes.filter((n) => n.notice_date > seen));
      })
      .catch(() => {
        /* 공지는 덤이라 실패하면 조용히 넘어감 */
      });
  }, [hydrated]);

  const open = notes.length > 0 && !pinModalOpen;
  const close = useCallback(() => {
    const newest = notes[0]?.notice_date;
    if (newest) writeStorage(STORAGE_KEYS.noticeSeen, newest);
    setNotes([]);
  }, [notes]);
  useDialog(open, close, { focusRef: closeRef, lockScroll: true });

  if (!open) return null;

  const several = notes.length > 1;
  const fixes = notes.flatMap((n) => n.fixes);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-3xl bg-surface p-6 shadow-pop"
      >
        <div className="mb-4 flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
            <Sparkles className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="whats-new-title" className="text-xl font-bold">
              새로 추가된 기능
            </h2>
            <p className="text-[0.9375rem] text-muted">
              {several
                ? `${monthDay(notes[notes.length - 1].notice_date)} ~ ${monthDay(notes[0].notice_date)} 정리`
                : `${monthDay(notes[0].notice_date)} 아침 정리`}
            </p>
          </div>
          <CloseButton label="공지 닫기" onClick={close} />
        </div>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {notes.map((note) => (
            <section key={note.notice_date} className="mb-4">
              {several && <h3 className="mb-2 text-[0.9375rem] font-semibold text-muted">{monthDay(note.notice_date)}</h3>}
              <ul className="flex flex-col gap-2.5">
                {note.features.map((f, i) => (
                  <li key={i} className="rounded-2xl bg-surface-2 px-4 py-3">
                    <p className="text-lg font-semibold">{f.title}</p>
                    <p className="mt-0.5 text-base leading-relaxed">{f.text}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {fixes.length > 0 && (
            <section className="mb-2 border-t border-line pt-4">
              <h3 className="mb-2 flex items-center gap-1.5 text-[0.9375rem] font-semibold text-muted">
                <Wrench className="size-4" aria-hidden />
                자잘한 수정
              </h3>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-[0.9375rem] leading-relaxed text-muted">
                {fixes.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <button
          ref={closeRef}
          type="button"
          onClick={close}
          className="mt-4 min-h-13 w-full rounded-2xl bg-primary text-lg font-semibold text-on-primary"
        >
          확인했어요
        </button>
      </div>
    </div>
  );
}
