"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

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
