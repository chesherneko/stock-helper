import { preferRecent, searchNewsQuery, type NewsItem } from "@/lib/adapters/googleNews";

/**
 * [Phase 4] 간밤 시장 뉴스 수집 (구글 뉴스 RSS, 키 불필요).
 * 네이버 뉴스 검색 API 는 NAVER API HUB 로 옮겨지며 결과를 AI 에 넣는 것을 약관으로 막아 쓰지 않습니다.
 * 제목·언론사·시각만 쓰고 본문은 가져오지 않습니다.
 */
export const BRIEFING_NEWS_QUERIES = ["뉴욕증시 마감", "국내증시 개장 전망", "반도체 환율"];
const PER_QUERY = 8;

/** 비교용 제목 (공백·기호·[속보] 같은 머리말 제거) */
function titleKey(title: string): string {
  return title
    .replace(/^\s*[[(【<][^\])】>]{1,12}[\])】>]\s*/, "")
    .replace(/[^0-9A-Za-z가-힣]/g, "")
    .toLowerCase();
}

export interface BriefingNewsResult {
  items: NewsItem[];
  failures: { query: string; reason: string }[];
}

export async function fetchBriefingNews(): Promise<BriefingNewsResult> {
  const settled = await Promise.allSettled(
    BRIEFING_NEWS_QUERIES.map((q) => searchNewsQuery(`${q} when:1d`, PER_QUERY)),
  );
  const seen = new Set<string>();
  const items: NewsItem[] = [];
  const failures: BriefingNewsResult["failures"] = [];
  settled.forEach((s, i) => {
    if (s.status === "rejected") {
      failures.push({ query: BRIEFING_NEWS_QUERIES[i], reason: s.reason instanceof Error ? s.reason.message : String(s.reason) });
      return;
    }
    for (const n of s.value) {
      const key = titleKey(n.title);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      items.push(n);
    }
  });
  return { items: preferRecent(items, Date.now(), 5).slice(0, 20), failures };
}
