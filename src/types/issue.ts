/** [Phase 2] 이슈·뉴스 탭 — stock_issue_cache.payload */
/** MIXED = 확인된 사실과 반대 방향의 전망이 함께 있어 한쪽으로 단정하기 어려움 */
export type SentimentBadge = "POSITIVE" | "DANGER" | "NEUTRAL" | "MIXED";
/** 공시 위험도: 호재성 / 위험 / 중립 */
export type RiskLevel = "POSITIVE" | "DANGER" | "NEUTRAL";

export interface DartAlert {
  raw_title: string;
  easy_explanation: string;
  risk_level: RiskLevel;
  /** 단기 매매에 민감한 키워드(유상증자, CB, 공급계약 등)가 들어간 공시 */
  is_sensitive: boolean;
  /** 감지된 민감 키워드 이름 (예: "유상증자") */
  keyword?: string;
  rcept_no: string;
  rcept_dt: string; // YYYY-MM-DD
  url: string;
}

export interface NewsLink {
  title: string;
  press: string;
  published_at: string; // ISO
  url: string;
  /** AI 판정: 사실 보도 / 의견·전망 (요약에 쓰인 기사만) */
  kind?: "FACT" | "OPINION";
  impact?: "POSITIVE" | "NEGATIVE" | "NEUTRAL";
  /** 같은 내용을 보도한 매체 수 */
  reported_by?: number;
}

/** 요약 이유 한 줄 + 근거 */
export interface ReasonItem {
  text: string;
  /** fact=사실 보도·공시 근거, opinion=의견·전망만 근거, headline=AI 없이 기사 제목 나열 */
  basis: "fact" | "opinion" | "headline";
  /** 주가에 보통 어떤 방향인지 (AI 판단) */
  effect?: "POSITIVE" | "NEGATIVE" | "NEUTRAL";
  /** 왜 그렇게 보는지, 주가로 어떻게 이어지는지 */
  why?: string;
  sources: { title: string; press: string; url: string }[];
  dart: { title: string; url: string }[];
}

/** 뉴스 거르기 집계 */
export interface NewsStats {
  total: number; // 검색된 기사 수
  dropped_unrelated: number; // 종목명 없음 + AI 무관 판정
  dropped_promo: number; // 광고·낚시
  dropped_roundup: number; // 시황 나열 기사
  dropped_duplicate: number; // 같은 내용 중복
  dropped_indirect: number; // 업종 기사에 이름만 등장
  facts: number; // 사실 보도
  major_facts?: number; // 사실 보도 중 주가에 영향 큰 일 (배지 집계에 반영)
  opinions: number; // 의견·전망 (참고만)
  positive: number; // 사실 보도 중 호재 (매체 수 가중 전)
  negative: number; // 사실 보도 중 악재
  score: number; // 코드 집계 점수 (+ 호재, - 악재)
}

/** 외부 소스별 수집 상태 */
export type SourceStatus = "ok" | "empty" | "missing_key" | "error" | "skipped";

export interface StockIssue {
  stock_code: string;
  stock_name: string;
  sentiment_badge: SentimentBadge;
  one_line_summary: string; // 요약 제목, 40자 이내
  /** 근거를 종합한 2~4문장 요약 (AI 가 없으면 비어 있을 수 있음) */
  summary?: string;
  three_line_reasons: string[];
  /** 근거가 달린 이유 (화면은 이것을 우선 사용) */
  reason_items?: ReasonItem[];
  news_stats?: NewsStats;
  /** 배지를 그렇게 정한 이유 (코드 집계) */
  badge_reason?: string;
  dart_alerts: DartAlert[];
  news_links: NewsLink[]; // 3~5건
  /** true = Gemini 요약, false = 키 누락·오류로 코드가 만든 기본 요약 */
  ai_generated: boolean;
  sources: { news: SourceStatus; dart: SourceStatus; ai: SourceStatus };
  /** 사용자에게 보여줄 한국어 안내 (키 누락, 일시 오류 등) */
  notices: string[];
  /** AI 가 일시 오류(503 등)로 빠짐 → 화면이 잠시 뒤 자동으로 다시 요청 */
  ai_retry?: boolean;
  /** 목록만 먼저 보낸 빠른 응답: AI 요약을 이어서 받아야 함 (저장되지 않음) */
  ai_pending?: boolean;
  generated_at: string;
}

export interface StockIssueResponse extends StockIssue {
  cached: boolean;
  expires_at: string | null;
}

/** 읽기 모드 본문 한 덩어리: p=문단, h=소제목, caption=사진·표 설명, quote=인용 */
export type ArticleBlock =
  | { type: "p" | "h" | "caption" | "quote"; text: string }
  /** 본문 사진: 주소만 전달하고 브라우저가 언론사 서버에서 바로 불러옴 (저장·중계하지 않음) */
  | { type: "img"; src: string; alt: string };

/** 읽기 모드 응답 (본문은 저장·캐시하지 않음) */
export type NewsReadResponse =
  | {
      ok: true;
      url: string;
      press: string | null;
      title: string;
      byline: string | null;
      published_at: string | null;
      blocks: ArticleBlock[];
    }
  | { ok: false; url: string; press: string | null; message: string };

/** 읽기 모드 기사 1건 AI 요약 (요약 문장만 잠시 기억, 본문은 저장하지 않음) */
export type NewsSummaryResponse = { ok: true; lines: string[] } | { ok: false; message: string; retry?: boolean };
