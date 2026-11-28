import type { NewsLink } from "@/types";
import { NotImplementedError } from "./notImplemented";

/** [Phase 2] 네이버 뉴스 검색 어댑터 — 최근 24시간 상위 8~10건 */
export interface NewsAdapter {
  searchRecent(keyword: string, limit: number): Promise<NewsLink[]>;
}

export const naverNewsAdapter: NewsAdapter = {
  async searchRecent() {
    throw new NotImplementedError("네이버 뉴스 검색", 2);
  },
};
