/** [Phase 2] 이슈·뉴스 탭 — stock_issue_cache.payload */
export type SentimentBadge = "POSITIVE" | "DANGER" | "NEUTRAL";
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
}

/** 외부 소스별 수집 상태 */
export type SourceStatus = "ok" | "empty" | "missing_key" | "error" | "skipped";

export interface StockIssue {
  stock_code: string;
  stock_name: string;
  sentiment_badge: SentimentBadge;
  one_line_summary: string; // 40자 이내
  three_line_reasons: string[];
  dart_alerts: DartAlert[];
  news_links: NewsLink[]; // 3~5건
  /** true = Gemini 요약, false = 키 누락·오류로 코드가 만든 기본 요약 */
  ai_generated: boolean;
  sources: { news: SourceStatus; dart: SourceStatus; ai: SourceStatus };
  /** 사용자에게 보여줄 한국어 안내 (키 누락, 일시 오류 등) */
  notices: string[];
  generated_at: string;
}

export interface StockIssueResponse extends StockIssue {
  cached: boolean;
  expires_at: string | null;
}

/** 읽기 모드 응답 (본문은 저장·캐시하지 않음) */
export type NewsReadResponse =
  | {
      ok: true;
      url: string;
      press: string | null;
      title: string;
      byline: string | null;
      published_at: string | null;
      paragraphs: string[];
    }
  | { ok: false; url: string; press: string | null; message: string };
