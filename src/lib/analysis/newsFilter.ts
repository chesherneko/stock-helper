import type { NewsLink } from "@/types";

/**
 * 뉴스 1차 필터 (AI 호출 전, 코드로만).
 * 1) 종목과 무관한 기사 제외 (제목에 종목명이 없음)
 * 2) 광고·리딩방·낚시성 기사 제외
 * 3) 여러 종목을 나열하는 시황·마감 기사 제외
 * 4) 같은 내용을 여러 매체가 받아쓴 기사는 1건으로 묶고 보도 매체 수를 셈
 */

export type DropReason = "unrelated" | "promo" | "roundup" | "duplicate";

export interface NewsCluster<T extends NewsLink = NewsLink> {
  /** 대표 기사 (묶음 중 가장 최근) */
  lead: T;
  /** 같은 내용을 보도한 기사 수 (대표 포함) */
  size: number;
  presses: string[];
}

export interface NewsFilterResult<T extends NewsLink = NewsLink> {
  clusters: NewsCluster<T>[];
  dropped: Record<DropReason, number>;
  total: number;
}

/** 리딩방·종목추천 광고·낚시성 제목 */
export const PROMO_RE =
  /(리딩방|무료\s*(종목|추천|리딩)|종목\s*추천|추천\s*종목|급등\s*(임박|예상|예고|확정)|폭등\s*(임박|예상)|수익률?\s*보장|카톡방|텔레그램방|오픈채팅|단톡|\[광고\]|\[AD\]|\[PR\]|\[협찬\]|투자\s*비법|대박\s*종목|10배|따라만|무료\s*상담|선착순)/i;

/** 여러 종목을 묶어 나열하는 시황·순위 기사 */
export const ROUNDUP_RE =
  /(\[?(마감|장중|개장|오전|오후)\s*시황\]?|코스피\s*마감|코스닥\s*마감|(코스피|코스닥|증시)\s*(상승|하락)\s*마감|오늘의\s*(증시|특징주|종목)|특징주\s*모음|상한가\s*(종목|모음)|급등락\s*종목|외국인\s*순매수\s*상위|기관\s*순매수\s*상위|거래대금\s*상위|시가총액\s*상위|\bTOP\s*\d+|주간\s*(증시|추천))/i;

/** 비교용 제목 정규화: [특징주] 같은 머리말·기호 제거 */
export function normalizeTitle(t: string): string {
  return t
    .replace(/^(\s*[\[［(【<〈][^\]］)】>〉]{1,12}[\]］)】>〉]\s*)+/, "")
    .replace(/[“”"'‘’`…·,.!?~:;()[\]{}<>|/\\\-–—_=+*&^%$#@]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** 글자 2-gram 집합 (한국어 띄어쓰기 차이에 강함) */
function bigrams(s: string): Set<string> {
  const t = s.replace(/\s+/g, "");
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

export function titleSimilarity(a: string, b: string): number {
  const A = bigrams(normalizeTitle(a));
  const B = bigrams(normalizeTitle(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export const DUPLICATE_SIMILARITY = 0.45;

/** 종목명 비교용 (공백·대소문자·(주) 무시) */
function compact(s: string): string {
  return s.replace(/\(주\)|㈜|주식회사/g, "").replace(/\s+/g, "").toLowerCase();
}

export function mentionsStock(title: string, names: string[]): boolean {
  const t = compact(title);
  return names.some((n) => {
    const c = compact(n);
    return c.length > 0 && t.includes(c);
  });
}

/** names: 종목명과 약칭 (stockNames()) */
export function filterNews<T extends NewsLink>(items: T[], names: string[]): NewsFilterResult<T> {
  const dropped: Record<DropReason, number> = { unrelated: 0, promo: 0, roundup: 0, duplicate: 0 };
  const kept: T[] = [];
  for (const n of items) {
    if (PROMO_RE.test(n.title)) dropped.promo++;
    else if (!mentionsStock(n.title, names)) dropped.unrelated++;
    else if (ROUNDUP_RE.test(n.title)) dropped.roundup++;
    else kept.push(n);
  }

  // 최신순으로 훑으며 비슷한 제목끼리 묶기
  const sorted = [...kept].sort((a, b) => b.published_at.localeCompare(a.published_at));
  const clusters: NewsCluster<T>[] = [];
  for (const n of sorted) {
    const hit = clusters.find((c) => titleSimilarity(c.lead.title, n.title) >= DUPLICATE_SIMILARITY);
    if (hit) {
      hit.size++;
      if (!hit.presses.includes(n.press)) hit.presses.push(n.press);
      dropped.duplicate++;
    } else {
      clusters.push({ lead: n, size: 1, presses: [n.press] });
    }
  }
  return { clusters, dropped, total: items.length };
}
