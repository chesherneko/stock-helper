/** [Phase 2] 이슈·뉴스 탭 — stock_issue_cache.payload */
export type SentimentBadge = "POSITIVE" | "DANGER" | "NEUTRAL";
export type RiskLevel = "HIGH" | "MEDIUM" | "LOW";

export interface DartAlert {
  raw_title: string;
  easy_explanation: string;
  risk_level: RiskLevel;
  rcept_no?: string;
  url?: string;
}

export interface NewsLink {
  title: string;
  press: string;
  published_at: string; // ISO
  url: string;
}

export interface StockIssue {
  stock_code: string;
  sentiment_badge: SentimentBadge;
  one_line_summary: string; // 40자 이내
  three_line_reasons: string[];
  dart_alerts: DartAlert[];
  news_links: NewsLink[]; // 3~5건
  generated_at: string;
}
