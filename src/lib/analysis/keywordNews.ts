/**
 * [공시·테마 레이더] 키워드 뉴스 — 코드 규칙 (SPEC_RADAR 1.2, 4.2).
 * DART 에 나오지 않는 인물(이재명·트럼프·젠슨황)과 비밀유지로 가려진 빅테크·빅파마 계약 기사를 구글 뉴스 RSS 로 보완합니다.
 * 네트워크를 쓰지 않는 순수 함수만 둡니다.
 */
import type { NewsLink, NewsKeyword, StockSearchItem } from "@/types";
import { PROMO_RE, ROUNDUP_RE, DUPLICATE_SIMILARITY, titleSimilarity } from "./newsFilter";

export interface KeywordQuery {
  keyword: NewsKeyword;
  /** 구글 뉴스 검색어 */
  query: string;
  /** 제목에 이 표현이 있어야 이 키워드 기사로 인정 */
  titleRe: RegExp;
}

/** 증시와 이어지는 기사만 오도록 증시 낱말을 함께 겁니다 (최근 2일) */
export const KEYWORD_QUERIES: KeywordQuery[] = [
  {
    keyword: "LEE_JM",
    query: "이재명 (증시 OR 주가 OR 관련주 OR 수혜주 OR 코스피 OR 정책) when:2d",
    titleRe: /이재명|李대통령|李 대통령/,
  },
  {
    keyword: "TRUMP",
    query: "트럼프 (증시 OR 관세 OR 관련주 OR 수혜주 OR 코스피 OR 주가) when:2d",
    titleRe: /트럼프|Trump/i,
  },
  {
    keyword: "JENSEN_HUANG",
    query: '(젠슨황 OR "젠슨 황") when:2d',
    titleRe: /젠슨\s*황|Jensen\s*Huang/i,
  },
  {
    keyword: "GLOBAL_DEAL",
    query:
      "(애플 OR 아마존 OR 화이자 OR 릴리 OR 노바티스 OR 머크 OR 빅파마 OR 글로벌제약사) (공급계약 OR 기술이전 OR 기술수출 OR 수주 OR 계약 OR 납품) when:2d",
    titleRe:
      /(애플(?!리케이)|아마존|\bApple\b|\bAmazon\b|빅파마|글로벌\s*제약|화이자|릴리|노바티스|머크|MSD|로슈|사노피|아스트라제네카|얀센|애브비|암젠|길리어드|노보\s*노디스크|모더나|다케다|바이엘|베링거)/i,
  },
];

export interface KeywordNewsCluster<T extends NewsLink = NewsLink> {
  keyword: NewsKeyword;
  lead: T;
  size: number;
}

/**
 * 키워드별 검색 결과 → 광고·시황 나열 기사·키워드 없는 기사를 빼고, 비슷한 제목은 1건으로 묶어 보도 매체 수를 셉니다.
 * 같은 기사가 여러 키워드에 걸리면 먼저 나온 키워드(KEYWORD_QUERIES 순서)에 둡니다.
 */
export function clusterKeywordNews<T extends NewsLink>(
  byKeyword: { keyword: NewsKeyword; items: T[] }[],
): KeywordNewsCluster<T>[] {
  const clusters: KeywordNewsCluster<T>[] = [];
  for (const { keyword, items } of byKeyword) {
    const re = KEYWORD_QUERIES.find((q) => q.keyword === keyword)?.titleRe;
    const sorted = [...items].sort((a, b) => b.published_at.localeCompare(a.published_at));
    for (const n of sorted) {
      if (PROMO_RE.test(n.title) || ROUNDUP_RE.test(n.title)) continue;
      if (re && !re.test(n.title)) continue;
      const hit = clusters.find((c) => titleSimilarity(c.lead.title, n.title) >= DUPLICATE_SIMILARITY);
      if (hit) {
        hit.size++;
        continue;
      }
      clusters.push({ keyword, lead: n, size: 1 });
    }
  }
  return clusters;
}

/**
 * 2글자 종목명 가운데 기사 제목에서 일반 낱말로 더 자주 쓰이는 것들은 빼고,
 * 널리 알려진 2글자 회사만 따로 인정합니다. (예: "대상", "한국", "동방" 오탐 방지)
 */
const TWO_CHAR_ALLOW = new Set(["기아", "한화", "효성", "농심", "하림", "동서", "영풍", "대웅", "한샘", "코웨이"]);
/** 3글자 이상이지만 일반 낱말과 겹치는 종목명 */
const NAME_BLOCKLIST = new Set(["에이스", "디지털", "코리아", "글로벌", "미래산업", "우리기술", "대한민국"]);

const compact = (s: string) => s.replace(/\(주\)|㈜|주식회사/g, "").replace(/\s+/g, "").toLowerCase();

/** 우선주(…우, …우B, …1우) 이름 */
const PREFERRED_RE = /(\d?우[A-C]?|\(전환\))$/;

export interface StockMatcher {
  match(title: string, max?: number): StockSearchItem[];
}

/**
 * stock_master 종목명(+약칭) → 제목 속 종목 찾기. 긴 이름부터 찾고, 찾은 자리는 지워
 * "현대차증권"이 "현대차"로도 잡히는 겹침을 막습니다.
 */
export function buildStockMatcher(stocks: StockSearchItem[], aliases: [string, string[]][] = []): StockMatcher {
  const byCode = new Map(stocks.map((s) => [s.stock_code, s]));
  const names: { key: string; stock: StockSearchItem }[] = [];
  const add = (name: string, stock: StockSearchItem) => {
    const key = compact(name);
    if (!key) return;
    if (key.length < 2) return;
    if (key.length === 2 && !TWO_CHAR_ALLOW.has(key)) return;
    if (/^[a-z0-9&.\-]{1,3}$/i.test(key)) return; // LG, SK, KT 같은 짧은 영문은 그룹 이름과 겹침
    if (NAME_BLOCKLIST.has(name.trim())) return;
    names.push({ key, stock });
  };
  for (const s of stocks) {
    if (PREFERRED_RE.test(s.stock_name.trim())) continue;
    add(s.stock_name, s);
  }
  for (const [code, list] of aliases) {
    const s = byCode.get(code);
    if (s) for (const n of list) add(n, s);
  }
  names.sort((a, b) => b.key.length - a.key.length);

  return {
    match(title: string, max = 4): StockSearchItem[] {
      let t = compact(title);
      const found: StockSearchItem[] = [];
      for (const { key, stock } of names) {
        if (found.length >= max) break;
        const i = t.indexOf(key);
        if (i < 0) continue;
        t = t.slice(0, i) + "\u0000".repeat(key.length) + t.slice(i + key.length);
        if (!found.some((f) => f.stock_code === stock.stock_code)) found.push(stock);
      }
      return found;
    },
  };
}

/** AI 가 없을 때 쓰는 코드 1줄 (연관 종목만 짚음). 종목이 없으면 null */
export function codeNewsSummary(stocks: StockSearchItem[]): string | null {
  if (!stocks.length) return null;
  return `기사에 ${stocks.map((s) => s.stock_name).join(", ")} 이름이 함께 나와요.`;
}
