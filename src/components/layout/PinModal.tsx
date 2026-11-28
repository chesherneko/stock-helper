"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Delete, Lock } from "lucide-react";
import { PIN_RE, useApp } from "./AppProvider";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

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

  const press = (k: string) => {
    setError(null);
    setPinValue((p) => (p.length < 4 ? p + k : p));
    inputRef.current?.focus();
  };
  const backspace = () => {
    setError(null);
    setPinValue((p) => p.slice(0, -1));
    inputRef.current?.focus();
  };

  const keyCls =
    "flex min-h-14 items-center justify-center rounded-2xl text-2xl font-semibold tabular-nums transition-colors hover:bg-surface-2 active:bg-surface-3 disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-title"
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl bg-surface p-6 shadow-pop"
      >
        <div className="mb-5 flex flex-col items-center text-center">
          <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-2">
            <Lock className="size-6" aria-hidden />
          </span>
          <h2 id="pin-title" className="mb-1.5 text-xl font-bold">
            {isChange ? "PIN 변경" : "PIN 4자리를 입력하세요"}
          </h2>
          <p className="text-[0.9375rem] leading-relaxed text-muted">
            {isChange
              ? "새 PIN을 넣으면 그 PIN의 관심종목 목록으로 바뀝니다."
              : "기억하기 쉬운 숫자 4자리를 정해 주세요. 다른 기기에서 같은 PIN을 넣으면 관심종목이 똑같이 보입니다."}
          </p>
        </div>

        {/* 실제 입력은 숨은 input 이 받고(키보드·모바일 숫자패드), 화면에는 점 4개로 표시 */}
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
          className="peer sr-only"
          aria-invalid={error ? true : undefined}
          aria-describedby="pin-error"
        />
        <div
          onClick={() => inputRef.current?.focus()}
          className="mb-2 flex justify-center gap-4 rounded-2xl py-3 peer-focus-visible:ring-2 peer-focus-visible:ring-ink/60"
          aria-hidden
        >
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`size-4 rounded-full transition-all ${
                i < pin.length ? "scale-110 bg-ink" : "bg-surface-3"
              } ${error ? "bg-up/70" : ""}`}
            />
          ))}
        </div>
        <p id="pin-error" role="alert" className="mb-3 min-h-6 text-center text-[0.9375rem] font-semibold text-up">
          {error}
        </p>

        <div className="mb-5 grid grid-cols-3 gap-1.5">
          {DIGITS.map((k) => (
            <button key={k} type="button" onClick={() => press(k)} disabled={busy} className={keyCls}>
              {k}
            </button>
          ))}
          <span />
          <button type="button" onClick={() => press("0")} disabled={busy} className={keyCls}>
            0
          </button>
          <button type="button" onClick={backspace} disabled={busy} aria-label="한 글자 지우기" className={keyCls}>
            <Delete className="size-6" aria-hidden />
          </button>
        </div>

        <div className="flex gap-2">
          {isChange && (
            <button
              type="button"
              onClick={closePinModal}
              className="min-h-13 flex-1 rounded-2xl bg-surface-2 text-lg font-semibold"
            >
              취소
            </button>
          )}
          <button
            type="submit"
            disabled={busy || pin.length !== 4}
            className="min-h-13 flex-[2] rounded-2xl bg-primary text-lg font-semibold text-on-primary transition-opacity disabled:opacity-30"
          >
            {busy ? "확인 중…" : isChange ? "변경하기" : "시작하기"}
          </button>
        </div>
      </form>
    </div>
  );
}
