"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PIN_RE, useApp } from "./AppProvider";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "지움", "0", "확인"] as const;

/**
 * 4자리 PIN 입력 모달.
 * 같은 PIN 을 다른 기기에서 입력하면 같은 관심종목을 보게 됩니다 (PIN 원문은 저장하지 않고 SHA-256 해시만 저장).
 */
export function PinModal() {
  const { pinModalOpen, pinHash, setPin, closePinModal } = useApp();
  const [pin, setPinValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const isChange = pinHash !== null;

  useEffect(() => {
    if (pinModalOpen) {
      setPinValue("");
      setError(null);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [pinModalOpen]);

  useEffect(() => {
    if (!pinModalOpen || !isChange) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePinModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinModalOpen, isChange, closePinModal]);

  if (!pinModalOpen) return null;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!PIN_RE.test(pin)) {
      setError("숫자 4자리를 모두 입력해 주세요.");
      return;
    }
    setBusy(true);
    try {
      await setPin(pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PIN을 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const press = (k: (typeof KEYS)[number]) => {
    setError(null);
    if (k === "지움") setPinValue((p) => p.slice(0, -1));
    else if (k === "확인") void submit();
    else setPinValue((p) => (p.length < 4 ? p + k : p));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-title"
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-2xl"
      >
        <h2 id="pin-title" className="mb-2 text-2xl font-bold">
          {isChange ? "PIN 변경" : "🔐 내 PIN 4자리"}
        </h2>
        <p className="mb-4 text-base text-muted">
          {isChange
            ? "새 PIN을 입력하면 그 PIN의 관심종목 목록으로 바뀝니다."
            : "처음이시면 기억하기 쉬운 숫자 4자리를 정해 주세요. 다른 기기에서 같은 PIN을 넣으면 관심종목이 똑같이 보입니다."}
        </p>

        <label htmlFor="pin-input" className="sr-only">
          PIN 숫자 4자리
        </label>
        <input
          ref={inputRef}
          id="pin-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          pattern="\d{4}"
          maxLength={4}
          value={pin}
          onChange={(e) => {
            setError(null);
            setPinValue(e.target.value.replace(/\D/g, "").slice(0, 4));
          }}
          className="mb-2 h-16 w-full rounded-xl border-2 border-line bg-surface-2 text-center text-4xl tracking-[0.6em] focus:border-accent"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "pin-error" : undefined}
        />
        <div className="mb-3 min-h-6 text-base font-bold text-up" id="pin-error" role="alert">
          {error}
        </div>

        <div className="mb-4 grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              disabled={busy}
              className={`min-h-14 rounded-xl border border-line text-xl font-bold active:scale-95 ${
                k === "확인"
                  ? "bg-accent text-white dark:text-black"
                  : "bg-surface-2 hover:bg-surface"
              }`}
            >
              {k}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {isChange && (
            <button
              type="button"
              onClick={closePinModal}
              className="min-h-12 flex-1 rounded-xl border border-line text-lg font-bold"
            >
              취소
            </button>
          )}
          <button
            type="submit"
            disabled={busy || pin.length !== 4}
            className="min-h-12 flex-1 rounded-xl bg-accent text-lg font-bold text-white disabled:opacity-40 dark:text-black"
          >
            {busy ? "저장 중…" : "시작하기"}
          </button>
        </div>
      </form>
    </div>
  );
}
