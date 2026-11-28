/** [Phase 4] 아침 1분 장전 브리핑 — morning_briefings.payload */
export type MoodLevel = "POSITIVE" | "NEUTRAL" | "CAUTION";

export interface MorningBriefing {
  briefing_date: string; // YYYY-MM-DD
  mood_level: MoodLevel;
  mood_one_line: string;
  fx_summary: string;
  hot_themes: string[]; // 3개
  detail_bullets: string[]; // 3~5줄
  /** true면 화면에 "예시" 표시 (실제 데이터 아님) */
  is_sample?: boolean;
}
