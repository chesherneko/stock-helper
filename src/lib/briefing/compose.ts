import type { AfterHoursItem, MarketIndexQuote, MoodLevel, MorningBriefing } from "@/types";
import { parseStoredAfterHours } from "./afterHours";
import type { BriefingText } from "@/lib/adapters/gemini";
import { FX_SYMBOL, formatClose, formatRate } from "./marketIndices";

/**
 * [Phase 4] Gemini 가 실패했을 때 쓰는 코드 기본 문장.
 * 수집한 수치만 옮겨 적고, 테마는 지어내지 않도록 비워 둡니다.
 */
export function fallbackBriefingText(indices: MarketIndexQuote[]): BriefingText {
  const us = indices.filter((q) => q.symbol !== FX_SYMBOL);
  const fx = indices.find((q) => q.symbol === FX_SYMBOL) ?? null;
  const avg = us.length ? us.reduce((s, q) => s + q.change_rate, 0) / us.length : 0;
  const sox = us.find((q) => q.symbol === "^SOX");

  let mood: MoodLevel = "NEUTRAL";
  if (us.length && (avg <= -0.7 || (sox && sox.change_rate <= -2))) mood = "CAUTION";
  else if (us.length && avg >= 0.5) mood = "POSITIVE";

  const ups = us.filter((q) => q.change_rate > 0).length;
  const downs = us.filter((q) => q.change_rate < 0).length;
  const dir = !us.length ? "" : ups === us.length ? "일제히 상승" : downs === us.length ? "일제히 하락" : "혼조";
  const lead = us.length ? [...us].sort((a, b) => Math.abs(b.change_rate) - Math.abs(a.change_rate))[0] : null;

  return {
    mood_level: mood,
    mood_one_line: lead ? `간밤 미 증시 ${dir}, ${lead.name} ${formatRate(lead.change_rate)}` : "간밤 미 증시 수치를 받지 못했어요",
    fx_summary: fx ? `원/달러 ${formatClose(fx)} (${formatRate(fx.change_rate)})` : "환율 수치를 받지 못했어요",
    hot_themes: [],
    detail_bullets: [
      ...indices.map((q) => `${q.name} ${formatClose(q)}, 전일 대비 ${formatRate(q.change_rate)}`),
      "AI 해설을 만들지 못해 오늘은 수치만 정리했어요.",
    ].slice(0, 6),
  };
}

export function assembleBriefing(args: {
  briefingDate: string;
  text: BriefingText;
  indices: MarketIndexQuote[];
  aiGenerated: boolean;
  newsCount: number;
  afterHoursTop?: AfterHoursItem[];
  generatedAt?: Date;
}): MorningBriefing {
  return {
    briefing_date: args.briefingDate,
    ...args.text,
    indices: args.indices,
    generated_at: (args.generatedAt ?? new Date()).toISOString(),
    ai_generated: args.aiGenerated,
    news_count: args.newsCount,
    after_hours_top: args.afterHoursTop ?? [],
  };
}

/** DB 에서 읽은 payload 를 화면용으로 검증 (형식이 다르면 null) */
export function parseStoredBriefing(raw: unknown, briefingDate: string): MorningBriefing | null {
  if (typeof raw !== "object" || raw === null) return null;
  const p = raw as Record<string, unknown>;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const mood = p.mood_level;
  if (mood !== "POSITIVE" && mood !== "NEUTRAL" && mood !== "CAUTION") return null;
  if (typeof p.mood_one_line !== "string") return null;
  const indices = Array.isArray(p.indices)
    ? (p.indices as Record<string, unknown>[]).filter(
        (q): q is MarketIndexQuote & Record<string, unknown> =>
          typeof q?.symbol === "string" &&
          typeof q.name === "string" &&
          typeof q.close === "number" &&
          typeof q.change_rate === "number",
      )
    : [];
  return {
    briefing_date: briefingDate,
    mood_level: mood,
    mood_one_line: p.mood_one_line,
    fx_summary: typeof p.fx_summary === "string" ? p.fx_summary : "",
    hot_themes: strings(p.hot_themes).slice(0, 3),
    detail_bullets: strings(p.detail_bullets).slice(0, 6),
    indices,
    generated_at: typeof p.generated_at === "string" ? p.generated_at : "",
    ai_generated: p.ai_generated !== false,
    news_count: typeof p.news_count === "number" ? p.news_count : 0,
    after_hours_top: parseStoredAfterHours(p.after_hours_top),
  };
}
