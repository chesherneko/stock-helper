"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, MessageSquareText } from "lucide-react";
import { api } from "@/lib/client/api";
import { useApp } from "./AppProvider";

const MAX = 2000;

/** [문의] 창: 추가했으면 하는 기능·불편한 점을 적어 관리자 메일로 보냄 */
export function FeedbackModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pinHash, selected } = useApp();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<null | { emailed: boolean }>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSent(null);
    setTimeout(() => ref.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 2) {
      setError("내용을 조금만 더 적어 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const context = selected ? `${selected.stock_name}(${selected.stock_code})` : null;
      const res = await api.sendFeedback(text.trim(), context, pinHash);
      setSent({ emailed: res.emailed });
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "보내지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-title"
        onSubmit={submit}
        className="w-full max-w-lg rounded-3xl bg-surface p-6 shadow-pop"
      >
        {sent ? (
          <div className="flex flex-col items-center py-4 text-center">
            <CheckCircle2 className="mb-3 size-12 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <h2 id="feedback-title" className="mb-1.5 text-xl font-bold">
              잘 보냈어요
            </h2>
            <p className="mb-6 text-[0.9375rem] text-muted">
              {sent.emailed
                ? "읽어 보고 반영할게요. 고맙습니다!"
                : "글은 잘 저장됐어요. 메일 알림은 가지 않았으니 따로 한 번 말해 주세요."}
            </p>
            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => setSent(null)}
                className="min-h-13 flex-1 rounded-2xl bg-surface-2 text-lg font-semibold"
              >
                하나 더 쓰기
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-13 flex-1 rounded-2xl bg-primary text-lg font-semibold text-on-primary"
              >
                닫기
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
                <MessageSquareText className="size-6" aria-hidden />
              </span>
              <div>
                <h2 id="feedback-title" className="text-xl font-bold">
                  문의하기
                </h2>
                <p className="text-[0.9375rem] text-muted">추가했으면 하는 기능이나 불편한 점을 편하게 적어 주세요.</p>
              </div>
            </div>
            <label htmlFor="feedback-text" className="sr-only">
              문의 내용
            </label>
            <textarea
              ref={ref}
              id="feedback-text"
              value={text}
              onChange={(e) => {
                setError(null);
                setText(e.target.value.slice(0, MAX));
              }}
              rows={6}
              placeholder="예) 관심종목에 메모를 달 수 있으면 좋겠어요."
              className="w-full resize-y rounded-2xl border border-line bg-surface-2 px-4 py-3 text-lg leading-relaxed outline-none focus:border-ink/40"
            />
            <div className="mt-1 mb-3 flex min-h-6 items-center justify-between gap-3 text-[0.9375rem]">
              <span role="alert" className="font-semibold text-up">
                {error}
              </span>
              <span className="shrink-0 text-sm text-muted tabular-nums">
                {text.length.toLocaleString("ko-KR")} / {MAX.toLocaleString("ko-KR")}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-13 flex-1 rounded-2xl bg-surface-2 text-lg font-semibold"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={busy || text.trim().length < 2}
                className="min-h-13 flex-[2] rounded-2xl bg-primary text-lg font-semibold text-on-primary transition-opacity disabled:opacity-30"
              >
                {busy ? "보내는 중…" : "보내기"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
