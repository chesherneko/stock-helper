/**
 * [공시·테마 레이더] 키워드 뉴스 — 코드 규칙 (SPEC_RADAR 1.2, 4.2).
 * DART 에 나오지 않는 인물(이재명·트럼프·젠슨황)과 비밀유지로 가려진 빅테크·빅파마 계약,
 * 그리고 주제·형식 키워드(조단위 계약·기술이전·비만·데이터센터·단독)를 구글 뉴스 RSS 로 보완합니다.
 * 네트워크를 쓰지 않는 순수 함수만 둡니다.
 */
import type { NewsLink, NewsKeyword, StockSearchItem } from "@/types";
import { PROMO_RE, ROUNDUP_RE, DUPLICATE_SIMILARITY, titleSimilarity } from "./newsFilter";

export interface KeywordQuery {
  keyword: NewsKeyword;
  /** 구글 뉴스 검색어 */
  query: string;
  /** 이 키워드 기사로 인정하는 제목인지 */
  accepts: (title: string) => boolean;
  /** 제목에 상장 종목 이름이 1개 이상 있어야 인정 (주제·형식 키워드의 잡음 거르기) */
  requireStock?: boolean;
}

/** 제목 맨 앞 [단독] 머리말 (문장 속 "단독 협상"·"단독 처리"는 아님) */
const EXCLUSIVE_RE = /^\s*(?:[\[［<〈(【]\s*단독\s*[\]］>〉)】]|단독\s)/;

export function isExclusiveTitle(title: string): boolean {
  return EXCLUSIVE_RE.test(title);
}

/**
 * 제목 속 가장 큰 "N조" 금액(조 단위 숫자). 없으면 null.
 * "2조원"·"1.5조"·"2兆"·"1조2천억"·"17조 수주" → 2·1.5·2·1·17. "조단위"·"兆 단위"는 1로 봅니다.
 * "제3조"(법 조항)·"3조합" 같은 낱말은 금액이 아님.
 */
export function maxTrillionInTitle(title: string): number | null {
  let max: number | null = null;
  for (const m of title.matchAll(/(제\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:조|兆)(?![합선치사정항])/g)) {
    if (m[1]) continue;
    const v = Number(m[2].replace(/,/g, ""));
    if (Number.isFinite(v) && v > 0) max = Math.max(max ?? 0, v);
  }
  if (max === null && /(?:조|兆)\s*단위/.test(title)) max = 1;
  return max;
}

const has = (re: RegExp) => (t: string) => re.test(t);
const none = (re: RegExp) => (t: string) => !re.test(t);
const all =
  (...fs: ((t: string) => boolean)[]) =>
  (t: string) =>
    fs.every((f) => f(t));

const CONTRACT_RE = /(수주|계약|공급|납품|기술\s*(?:수출|이전)|라이[선센]스)/;
/** "6조원 시장", "6조원 위식도질환 시장" 같은 시장 크기 */
const MARKET_SIZE_RE = /(?:조|兆)\s*원?\s*(?:규모\s*)?(?:\S+\s+)?시장/;
const MEGA_EXCLUDE_RE = /(예산|발주\s*계획|자사주|유동성|펀드|\bPF\b|증안|투자\s*(?:협약|유치)|보험|세수|부채|적자|시가\s*총액|시총)/i;

const DATA_CENTER_RE = /데이터\s*센터|\bIDC\b/i;
const DATA_CENTER_ACTION_RE = /(건설|착공|준공|수주|공급|납품|계약|전력|변압기|케이블|냉각|증설|구축|임차)/;
/** [사설]·칼럼·행사 기사, "포항시, …"처럼 지자체가 주어인 투자협약 기사 */
const OPINION_EVENT_RE = /^\s*[\[(【<]\s*(?:사설|칼럼|기고|시론|기자수첩)|서밋|포럼|세미나|[컨콘]퍼런스|박람회/;
const LOCAL_GOV_RE = /^\s*\S{1,5}(?:시|군|구|도)(?:의회|청)?\s*[,·]/;

const TECH_TRANSFER_RE = /기술\s*(?:이전|수출)|라이[선센]스\s*아웃|\bL\/O\b/i;
const TECH_EXCLUDE_RE = /(대학|산학|표창|공모|촉진\s*계획|수출\s*통제|항만|학회|포럼)/;

const OBESITY_RE = /(비만|GLP-?1|위고비|마운자로|젭바운드|세마글루타이드|터제파타이드|오르포글리프론)/i;
const OBESITY_EXCLUDE_RE = /(식단|운동법|레시피|학회|학술|수상|교수|병원|진료\s*지침|다이어트\s*(?:법|방법))/;

const EXCLUSIVE_EXCLUDE_RE = /(전속\s*계약|소속사|열애|결혼|이혼|(?:시|구|군|도)의원)/;

/**
 * 증시와 이어지는 기사만 오도록 증시 낱말을 함께 겁니다 (최근 2일).
 * 순서가 곧 우선순위: 한 기사가 여러 키워드에 걸리면 먼저 나온 키워드에 둡니다.
 * 단독은 맨 끝(다른 키워드에 안 걸린 단독 기사만). 대신 [단독] 머리말 기사는 키워드와 상관없이 단독 배지가 붙습니다.
 */
export const KEYWORD_QUERIES: KeywordQuery[] = [
  {
    keyword: "LEE_JM",
    query: "이재명 (증시 OR 주가 OR 관련주 OR 수혜주 OR 코스피 OR 정책) when:2d",
    accepts: has(/이재명|李대통령|李 대통령/),
  },
  {
    keyword: "TRUMP",
    query: "트럼프 (증시 OR 관세 OR 관련주 OR 수혜주 OR 코스피 OR 주가) when:2d",
    accepts: has(/트럼프|Trump/i),
  },
  {
    keyword: "JENSEN_HUANG",
    query: '(젠슨황 OR "젠슨 황") when:2d',
    accepts: has(/젠슨\s*황|Jensen\s*Huang/i),
  },
  {
    keyword: "GLOBAL_DEAL",
    query:
      "(애플 OR 아마존 OR 화이자 OR 릴리 OR 노바티스 OR 머크 OR 빅파마 OR 글로벌제약사) (공급계약 OR 기술이전 OR 기술수출 OR 수주 OR 계약 OR 납품) when:2d",
    accepts: has(
      /(애플(?!리케이)|아마존|\bApple\b|\bAmazon\b|빅파마|글로벌\s*제약|화이자|릴리|노바티스|머크|MSD|로슈|사노피|아스트라제네카|얀센|애브비|암젠|길리어드|노보\s*노디스크|모더나|다케다|바이엘|베링거)/i,
    ),
  },
  {
    keyword: "MEGA_CONTRACT",
    query: '("조원" OR "조 원" OR 兆 OR 조단위) (수주 OR 공급계약 OR 계약 OR 기술수출) when:2d',
    accepts: all(
      (t) => (maxTrillionInTitle(t) ?? 0) >= 1,
      has(CONTRACT_RE),
      none(MARKET_SIZE_RE),
      none(MEGA_EXCLUDE_RE),
    ),
    requireStock: true,
  },
  {
    keyword: "TECH_TRANSFER",
    query: "(기술이전 OR 기술수출 OR 라이선스아웃) when:2d",
    accepts: all(has(TECH_TRANSFER_RE), none(TECH_EXCLUDE_RE)),
    requireStock: true,
  },
  {
    keyword: "OBESITY",
    query:
      '(비만치료제 OR 비만약 OR "비만 신약" OR GLP-1 OR 위고비 OR 마운자로) (주가 OR 관련주 OR 특징주 OR 임상 OR 기술이전 OR 계약 OR 허가 OR 출시) when:2d',
    accepts: all(has(OBESITY_RE), none(OBESITY_EXCLUDE_RE)),
    requireStock: true,
  },
  {
    keyword: "DATA_CENTER",
    query: "데이터센터 (건설 OR 착공 OR 수주 OR 공급 OR 전력 OR 냉각 OR 증설 OR 임차) when:2d",
    accepts: all(has(DATA_CENTER_RE), has(DATA_CENTER_ACTION_RE), none(OPINION_EVENT_RE), none(LOCAL_GOV_RE)),
    requireStock: true,
  },
  {
    keyword: "EXCLUSIVE",
    query: "단독 (주가 OR 수주 OR 계약 OR 인수 OR 매각 OR 투자 OR 상장 OR 공급) when:2d",
    accepts: all(has(EXCLUSIVE_RE), none(EXCLUSIVE_EXCLUDE_RE)),
    requireStock: true,
  },
];

export interface KeywordNewsCluster<T extends NewsLink = NewsLink> {
  keyword: NewsKeyword;
  lead: T;
  size: number;
}

/**
 * 키워드별 검색 결과 → 광고·시황 나열 기사·키워드 규칙에 맞지 않는 기사를 빼고, 비슷한 제목은 1건으로 묶어 보도 매체 수를 셉니다.
 * requireStock 키워드는 hasStock(제목)이 참인 기사만 받습니다.
 * 같은 기사가 여러 키워드에 걸리면 먼저 나온 키워드(KEYWORD_QUERIES 순서)에 둡니다.
 */
export function clusterKeywordNews<T extends NewsLink>(
  byKeyword: { keyword: NewsKeyword; items: T[] }[],
  hasStock: (title: string) => boolean = () => true,
): KeywordNewsCluster<T>[] {
  const order = (k: NewsKeyword) => KEYWORD_QUERIES.findIndex((q) => q.keyword === k);
  const sortedGroups = [...byKeyword].sort((a, b) => order(a.keyword) - order(b.keyword));
  const clusters: KeywordNewsCluster<T>[] = [];
  for (const { keyword, items } of sortedGroups) {
    const rule = KEYWORD_QUERIES.find((q) => q.keyword === keyword);
    const sorted = [...items].sort((a, b) => b.published_at.localeCompare(a.published_at));
    for (const n of sorted) {
      if (PROMO_RE.test(n.title) || ROUNDUP_RE.test(n.title)) continue;
      if (rule && !rule.accepts(n.title)) continue;
      if (rule?.requireStock && !hasStock(n.title)) continue;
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
