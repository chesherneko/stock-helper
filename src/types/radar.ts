/** [공시·테마 레이더] 4번째 메인 탭 — API 응답 타입 (서버·브라우저 공용) */
import type { DataSource, StockSearchItem } from "./stock";

/** 코드 규칙으로만 붙이는 DART 공시 태그 (SPEC_RADAR 3.2) */
export const RADAR_TAGS = [
  "TRILLION_CONTRACT",
  "SUPPLY_CONTRACT",
  "THIRD_PARTY_CAP",
  "BIG_BUYBACK",
  "BIO_TECH",
  "BIG_TECH_PHARMA",
] as const;
export type RadarTag = (typeof RADAR_TAGS)[number];

export const RADAR_TAG_LABEL: Record<RadarTag, string> = {
  TRILLION_CONTRACT: "조 단위 계약",
  SUPPLY_CONTRACT: "단일 공급계약",
  THIRD_PARTY_CAP: "제3자 유증",
  BIG_BUYBACK: "대규모 자사주",
  BIO_TECH: "바이오·기술이전",
  BIG_TECH_PHARMA: "빅테크·빅파마",
};

/** 단기 영향: 호재 / 악재주의 / 중립 */
export type RadarImpact = "POSITIVE" | "CAUTION" | "NEUTRAL";

/** 본문에서 코드로 뽑은 핵심 수치 (없으면 null) */
export interface RadarExtractedMeta {
  /** 계약·조달·취득 금액 (원) */
  amountKrw: number | null;
  /** 최근 매출액 대비 비율 (%) */
  salesRatioPct: number | null;
  /** 계약 상대방 */
  counterparty: string | null;
  /** 유상증자 배정방식 (예: 제3자배정증자) */
  allotmentType: string | null;
  /** 자사주: 취득 / 신탁 / 소각 */
  buybackType: "ACQUIRE" | "TRUST" | "CANCEL" | null;
  /** 발행주식총수 대비 비율 (%) — 자사주 */
  sharesRatioPct: number | null;
  /** 본문에서 찾은 빅테크·글로벌 제약사 이름 */
  partners: string[];
  /** 정정 공시 여부 */
  correction: boolean;
}

export interface RadarDartItem {
  rcept_no: string;
  /** YYYY-MM-DD (DART 접수일) */
  rcept_dt: string;
  /** 레이더가 이 공시를 처음 확인한 시각 (ISO). DART 목록에는 접수 시각이 없어 대신 씁니다. */
  found_at: string;
  stock: StockSearchItem;
  report_nm: string;
  /** 제목 + 핵심 수치 한 줄 (예: 단일판매ㆍ공급계약체결 (1.2조원 · 매출 대비 48.2%)) */
  headline: string;
  tags: RadarTag[];
  meta: RadarExtractedMeta;
  /** 카드 하단 수치 칩 */
  chips: { label: string; value: string }[];
  /** 1줄 쉬운 해설 (AI, 실패하면 코드 문장) */
  summary: string;
  impact: RadarImpact;
  ai_generated: boolean;
  url: string;
}

export type RadarDay = "today" | "prev";

export interface RadarDartResponse {
  day: RadarDay;
  /** 스캔 대상 날짜 YYYY-MM-DD (KST) */
  target_date: string;
  items: RadarDartItem[];
  /** 본문 확인을 기다리는 후보 공시 수 (> 0 이면 [이어서 더 불러오기]) */
  pending_count: number;
  /** 지금까지 훑어본 코스피·코스닥 후보 공시 수 */
  scanned_count: number;
  /** 마지막으로 DART 를 확인한 시각 (ISO). 아직 한 번도 안 했으면 null */
  synced_at: string | null;
  /** 다른 화면이 지금 불러오는 중이라 이번에는 저장된 결과만 보여 줌 */
  busy: boolean;
  notices: string[];
  source: DataSource;
}

/** 키워드 뉴스 그룹 (SPEC_RADAR 1.2) */
export const NEWS_KEYWORDS = ["LEE_JM", "TRUMP", "JENSEN_HUANG", "GLOBAL_DEAL"] as const;
export type NewsKeyword = (typeof NEWS_KEYWORDS)[number];

export const NEWS_KEYWORD_LABEL: Record<NewsKeyword, string> = {
  LEE_JM: "이재명",
  TRUMP: "트럼프",
  JENSEN_HUANG: "젠슨황",
  GLOBAL_DEAL: "애플·아마존·빅파마",
};

export interface RadarNewsItem {
  id: string;
  keyword: NewsKeyword;
  title: string;
  url: string;
  press: string;
  published_at: string;
  /** 같은 내용을 보도한 매체 수 */
  cluster_count: number;
  stocks: StockSearchItem[];
  /** 1줄 증시 영향 요약 (AI). 없으면 null */
  summary: string | null;
  ai_generated: boolean;
}

export interface RadarNewsResponse {
  items: RadarNewsItem[];
  synced_at: string | null;
  busy: boolean;
  notices: string[];
  source: DataSource;
}

export interface HighGrowthItem {
  stock: StockSearchItem;
  base_year: number;
  fs_div: "CFS" | "OFS";
  /** 오래된 해 → 최근 해 순서, 4개년 */
  op_profits: { year: number; amount: number }[];
  /** 3개 구간 성장률 (%) */
  growth_rates: number[];
  /** 3년 연평균 성장률 (%) */
  cagr_pct: number;
  /** 배치 실행 시점 시가총액 (원). 못 받았으면 null */
  market_cap: number | null;
}

export interface HighGrowthResponse {
  base_year: number | null;
  items: HighGrowthItem[];
  updated_at: string | null;
  notices: string[];
  source: DataSource;
}

/** [3년 고성장주 → 최근 공시] 공시 종류 (제목 규칙으로만 나눔) */
export const GROWTH_DISC_KINDS = ["NOTABLE", "EARNINGS", "STAKE", "OTHER"] as const;
export type GrowthDisclosureKind = (typeof GROWTH_DISC_KINDS)[number];

export const GROWTH_DISC_KIND_LABEL: Record<GrowthDisclosureKind, string> = {
  NOTABLE: "눈여겨볼 공시",
  EARNINGS: "실적·정기보고",
  STAKE: "지분 변동",
  OTHER: "그 밖의 공시",
};

export interface GrowthDisclosureItem {
  rcept_no: string;
  /** YYYY-MM-DD */
  rcept_dt: string;
  report_nm: string;
  /** 공시 제출인 */
  flr_nm: string;
  url: string;
  stock: StockSearchItem;
  kind: GrowthDisclosureKind;
  /** 공시 레이더가 원문까지 확인한 공시면 그 결과 (최근 7일 안) */
  radar: { tags: RadarTag[]; headline: string; summary: string; impact: RadarImpact; ai_generated: boolean } | null;
}

export interface GrowthDisclosuresResponse {
  /** 최근 며칠 공시인지 */
  days: number;
  items: GrowthDisclosureItem[];
  /** 고성장주 가운데 공시 목록을 받은 회사 수 / 전체 */
  covered: number;
  total: number;
  synced_at: string | null;
  busy: boolean;
  notices: string[];
  source: DataSource;
}
