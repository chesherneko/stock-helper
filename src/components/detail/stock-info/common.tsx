"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { formatKrwShort } from "@/lib/format/money";

/** [종목 정보] 6개 섹션 id (퀵 점프 바와 카드가 함께 씀) */
export const SECTIONS = [
  { id: "key", label: "주요정보" },
  { id: "performance", label: "실적" },
  { id: "finance", label: "재무" },
  { id: "dividend", label: "배당" },
  { id: "peers", label: "업계비교" },
  { id: "analyst", label: "애널리스트" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

export function sectionDomId(id: SectionId): string {
  return `stock-info-${id}`;
}

/** 카드 통일 패턴: [제목 + 1줄 핵심 판정] → [시각화] → [자세히 보기] */
export function InfoCard({
  id,
  title,
  verdict,
  aside,
  children,
}: {
  id: SectionId;
  title: string;
  verdict?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={sectionDomId(id)}
      aria-label={title}
      className="flex scroll-mt-20 flex-col gap-4 rounded-2xl border border-line p-4 min-[420px]:p-5"
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold">{title}</h3>
          {aside}
        </div>
        {verdict && <div className="text-base font-semibold leading-relaxed">{verdict}</div>}
      </div>
      {/* 카드 안 구역 사이마다 구분선 (빈 칸으로 렌더링되는 null 은 자식이 아니라 선이 생기지 않음) */}
      <div className="flex flex-col gap-4 [&>*+*]:border-t [&>*+*]:border-line [&>*+*]:pt-4">{children}</div>
    </section>
  );
}

/** 데이터가 없을 때 그래프 대신 보이는 1줄 안내 카드 (높이 48px) */
export function CollapsedCard({ id, title, text }: { id: SectionId; title: string; text: string }) {
  return (
    <section
      id={sectionDomId(id)}
      aria-label={title}
      className="flex min-h-12 scroll-mt-20 items-center gap-3 rounded-2xl border border-line px-4 py-2 text-base"
    >
      <h3 className="shrink-0 font-bold">{title}</h3>
      <p className="min-w-0 text-muted">{text}</p>
    </section>
  );
}

export function CardSkeleton({ id, title, rows = 3 }: { id: SectionId; title: string; rows?: number }) {
  return (
    <section
      id={sectionDomId(id)}
      aria-label={`${title} 불러오는 중`}
      aria-busy="true"
      className="flex scroll-mt-20 flex-col gap-3 rounded-2xl border border-line p-5"
    >
      <h3 className="text-lg font-bold">{title}</h3>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`skeleton h-5 ${i % 2 ? "w-8/12" : "w-11/12"}`} />
      ))}
    </section>
  );
}

/** 펼쳐보기 (버튼 최소 높이 48px) */
export function Expand({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-full items-center justify-between rounded-xl bg-surface-2 px-4 text-base font-semibold hover:bg-surface-3"
      >
        {label}
        <ChevronDown className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="mt-3">
          {children}
        </div>
      )}
    </div>
  );
}

/** 숫자 칸 1개 (2칸·3칸·4칸 그리드용) */
export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "up" | "down" | "muted" }) {
  const color = tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "muted" ? "text-muted" : "";
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-surface-2 px-3 py-2.5">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className={`break-keep text-lg font-bold tabular-nums ${color}`}>{value}</p>
      {sub && <p className="text-sm text-muted">{sub}</p>}
    </div>
  );
}

/** 이름-값 한 줄 (펼쳐보기 목록용) */
export function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line py-2 text-base last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className="text-right font-semibold tabular-nums">{value}</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 표시 도우미 (계산은 서버가 끝냈고, 여기서는 글자로만 바꿈)
// ─────────────────────────────────────────────────────────────

export function won(v: number | null | undefined): string {
  return v === null || v === undefined || !Number.isFinite(v) ? "—" : `${Math.round(v).toLocaleString("ko-KR")}원`;
}

/** 억원 → "1,049조 4,070억원" / "182억원" / "0.2억원" */
export function eokText(eok: number | null | undefined): string {
  if (eok === null || eok === undefined || !Number.isFinite(eok)) return "—";
  if (Math.abs(eok) < 1) return `${eok.toFixed(1)}억원`;
  return `${formatKrwShort(eok * 1e8)}원`;
}

/** 억원 → 좁은 표용 "1,049조" / "7,889억" */
export function eokCompact(eok: number | null | undefined): string {
  if (eok === null || eok === undefined || !Number.isFinite(eok)) return "—";
  if (Math.abs(eok) >= 10_000) return `${Math.round(eok / 10_000).toLocaleString("ko-KR")}조`;
  return `${Math.round(eok).toLocaleString("ko-KR")}억`;
}

/** 원 → "19조 5,253억" */
export function krw(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : formatKrwShort(v);
}

export function pct(v: number | null | undefined, sign = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${sign && v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}

export function signTone(v: number | null | undefined): "up" | "down" | undefined {
  if (v === null || v === undefined || v === 0) return undefined;
  return v > 0 ? "up" : "down";
}

/** "2026-06-19" → "2026년 6월 19일" */
export function dateKo(iso: string | null | undefined): string {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : "—";
}

/** "2026-11-24" → "26.11.24" (좁은 목록용) */
export function dateShort(iso: string | null | undefined): string {
  const m = iso?.match(/^\d{2}(\d{2})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : "—";
}
