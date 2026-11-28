import type { MorningBriefing } from "@/types";

/**
 * [Phase 1 예시] 아침 브리핑 UI 확인용 샘플.
 * Phase 4 에서 GitHub Actions 배치가 morning_briefings 에 저장한 실제 데이터로 교체됩니다.
 * 수치는 화면 구성을 보여주기 위한 예시이며 실제 시장 데이터가 아닙니다.
 */
export const SAMPLE_BRIEFING: MorningBriefing = {
  briefing_date: "2026-01-01",
  mood_level: "NEUTRAL",
  mood_one_line: "간밤 미 증시 혼조, 반도체만 강세 (예시)",
  fx_summary: "원/달러 1,3xx원대 보합 (예시)",
  hot_themes: ["반도체", "방산·조선", "전력기기"],
  detail_bullets: [
    "이 영역은 매일 아침 8시 15분에 자동으로 만들어지는 브리핑이 들어갈 자리입니다.",
    "미국 4대 지수(다우·S&P500·나스닥·필라델피아 반도체)의 간밤 흐름을 한 줄로 요약합니다.",
    "원/달러 환율 수치와 한 줄 해석을 보여드립니다.",
    "오늘 주목할 테마 3개를 골라 드립니다.",
    "지금 보이는 문구와 숫자는 모두 예시이며, Phase 4에서 실제 데이터로 바뀝니다.",
  ],
  is_sample: true,
};
