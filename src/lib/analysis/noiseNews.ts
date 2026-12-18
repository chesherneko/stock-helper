import type { NewsLink } from "@/types";
import { filterNews } from "./newsFilter";

/**
 * [오늘의 후보] 기업 고유 기사만 남기기 — 100% 코드.
 * 정치인·인물 중심 기사와 거시 시황 기사는 버리고, 실적·수주·계약·리포트 같은 회사 고유 재료를 앞에 둡니다.
 */

/** 제목에 이 낱말이 있으면 버림 (정치·인물·거시 시황) */
export const NOISE_RE =
  /대통령|트럼프|이재명|윤석열|젠슨\s*황|머스크|여당|야당|국회|총선|대선|선거|관세|금리|환율|FOMC|연준|파월|기준금리|물가|CPI|유가|지정학|전쟁|코스피\s*\d|코스닥\s*\d|[마개]감\s*시황|증시\s*(?:요약|전망|브리핑)|오늘의\s*증시|장\s*마감|외인\s*매도\s*폭탄/i;

/** 회사 고유 재료 낱말 (앞에 둠) */
export const COMPANY_RE =
  /실적|영업이익|매출|흑자|수주|계약|공급|납품|수출|리포트|목표가|목표\s*주가|투자의견|특허|허가|승인|임상|인수|합병|증설|양산|출시|기술이전|자사주/;

export const NEWS_DAYS = 7;

export function isNoiseTitle(title: string): boolean {
  return NOISE_RE.test(title);
}

/**
 * 종목 이름으로 받은 기사 → 최근 days 일 기사 중 잡음을 빼고, 같은 내용은 묶고, 회사 재료 기사를 앞에 둬 limit 건.
 * 구글 검색의 when:7d 가 가끔 오래된 기사를 섞으므로 발행 시각을 코드로 한 번 더 확인합니다.
 */
export function pickCompanyNews<T extends NewsLink>(items: T[], names: string[], now = Date.now(), limit = 5, days = NEWS_DAYS): T[] {
  const since = now - days * 86_400_000;
  const fresh = items.filter((n) => {
    const t = Date.parse(n.published_at);
    return Number.isFinite(t) && t >= since && t <= now + 3_600_000 && !isNoiseTitle(n.title);
  });
  const leads = filterNews(fresh, names).clusters.map((c) => c.lead);
  const company = leads.filter((n) => COMPANY_RE.test(n.title));
  const other = leads.filter((n) => !COMPANY_RE.test(n.title));
  return [...company, ...other].slice(0, limit);
}
