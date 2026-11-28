import type { MorningBriefing, StockIssue } from "@/types";
import { NotImplementedError } from "./notImplemented";

/**
 * [Phase 2·4] Gemini 어댑터 (Structured JSON Output).
 * 환각 방지: LLM 은 텍스트 요약·분류·쉬운 풀이만 담당하고, 모든 수치는 코드로 계산합니다.
 */
export interface LlmAdapter {
  summarizeIssue(input: { stockName: string; newsText: string; dartTitles: string[] }): Promise<
    Omit<StockIssue, "stock_code" | "generated_at" | "news_links">
  >;
  explainFinancials(input: { stockName: string; facts: string[] }): Promise<string[]>;
  generateBriefing(input: { marketFacts: string[]; headlines: string[] }): Promise<MorningBriefing>;
}

export const geminiAdapter: LlmAdapter = {
  async summarizeIssue() {
    throw new NotImplementedError("Gemini 이슈 요약", 2);
  },
  async explainFinancials() {
    throw new NotImplementedError("Gemini 재무 해설", 2);
  },
  async generateBriefing() {
    throw new NotImplementedError("Gemini 아침 브리핑", 4);
  },
};
