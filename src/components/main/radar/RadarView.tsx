"use client";

import { useState } from "react";
import { DartRadarPanel } from "./DartRadarPanel";
import { KeywordNewsPanel } from "./KeywordNewsPanel";
import { HighGrowthPanel } from "./HighGrowthPanel";

type RadarSub = "dart" | "news" | "growth";

const SUBS: { key: RadarSub; long: string; short: string }[] = [
  { key: "dart", long: "DART 공시 레이더", short: "공시 레이더" },
  { key: "news", long: "키워드 뉴스", short: "키워드 뉴스" },
  { key: "growth", long: "3년 고성장주", short: "고성장주" },
];

/** [공시·테마 레이더] 4번째 메인 탭 — 서브 탭 3개 */
export function RadarView() {
  const [sub, setSub] = useState<RadarSub>("dart");
  return (
    <section aria-label="공시·테마 레이더" className="@container flex flex-col gap-3 px-2">
      <div role="group" aria-label="레이더 종류" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
        {SUBS.map((s) => {
          const on = s.key === sub;
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() => setSub(s.key)}
              className={`flex min-h-12 items-center justify-center rounded-lg px-2 text-center text-[0.9375rem] font-semibold leading-tight break-keep transition-colors ${
                on ? "bg-surface text-ink shadow-card dark:bg-surface-3" : "text-muted hover:text-ink"
              }`}
            >
              <span className="@xl:hidden">{s.short}</span>
              <span className="hidden @xl:inline">{s.long}</span>
            </button>
          );
        })}
      </div>
      {sub === "dart" && <DartRadarPanel />}
      {sub === "news" && <KeywordNewsPanel />}
      {sub === "growth" && <HighGrowthPanel />}
    </section>
  );
}
