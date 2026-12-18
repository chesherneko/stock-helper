import type {
  ScreenerResponse,
  ApiErrorBody,
  BriefingTodayResponse,
  ChartAiResponse,
  ChartAnalysisResponse,
  ChartPreset,
  ChartRange,
  FinancialResponse,
  MarketScope,
  ThemeRankDay,
  ThemeRankResponse,
  HighGrowthResponse,
  MarketSnapshotResponse,
  InvestorFlowResponse,
  NewsReadResponse,
  NewsSummaryResponse,
  QuotesResponse,
  RadarDartResponse,
  RadarDay,
  RadarNewsResponse,
  ReleaseNotesResponse,
  SearchResponse,
  StockIssueResponse,
  StockOverviewResponse,
  SurgeReasonsResponse,
  SurgeResponse,
  WatchlistPatchBody,
  WatchlistResponse,
} from "@/types";
import { STORAGE_KEYS, readStorage } from "./storage";

/** AI 요약·강제 새로고침 요청에는 저장된 PIN 해시를 자동으로 붙임 (서버가 확인) */
function storedPin(): string | undefined {
  return readStorage(STORAGE_KEYS.pinHash) ?? undefined;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: ApiErrorBody["code"],
  ) {
    super(message);
  }
}

async function request<T>(url: string, init: RequestInit & { pinHash?: string } = {}): Promise<T> {
  const { pinHash, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(pinHash ? { "x-user-pin-hash": pinHash } : {}),
        ...headers,
      },
    });
  } catch {
    throw new ApiError("서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.", 0);
  }
  const body = (await res.json().catch(() => null)) as T | ApiErrorBody | null;
  if (!res.ok) {
    const err = body as ApiErrorBody | null;
    throw new ApiError(err?.error ?? `요청 실패 (${res.status})`, res.status, err?.code);
  }
  return body as T;
}

export const api = {
  sendFeedback: (message: string, context: string | null, pinHash: string | null) =>
    request<{ ok: true; emailed: boolean; saved: boolean }>("/api/feedback", {
      method: "POST",
      pinHash: pinHash ?? undefined,
      body: JSON.stringify({ message, context }),
    }),
  getBriefing: (signal?: AbortSignal) => request<BriefingTodayResponse>("/api/briefing/today", { signal }),
  search: (q: string, signal?: AbortSignal) =>
    request<SearchResponse>(`/api/stocks/search?q=${encodeURIComponent(q)}`, { signal }),
  getWatchlist: (pinHash: string) => request<WatchlistResponse>("/api/watchlist", { pinHash }),
  addWatchlist: (pinHash: string, stock_code: string) =>
    request<WatchlistResponse>("/api/watchlist", {
      method: "POST",
      pinHash,
      body: JSON.stringify({ stock_code }),
    }),
  patchWatchlist: (pinHash: string, body: WatchlistPatchBody) =>
    request<WatchlistResponse>("/api/watchlist", {
      method: "PATCH",
      pinHash,
      body: JSON.stringify(body),
    }),
  removeWatchlist: (pinHash: string, stock_code: string) =>
    request<WatchlistResponse>(`/api/watchlist?code=${encodeURIComponent(stock_code)}`, {
      method: "DELETE",
      pinHash,
    }),
  /** stage "quick": 캐시가 없으면 AI 요약 전 기사·공시 목록만 먼저 (ai_pending: true) */
  getIssue: (code: string, force = false, signal?: AbortSignal, stage: "quick" | "full" = "full") =>
    request<StockIssueResponse>(
      `/api/stocks/${encodeURIComponent(code)}/issue${force ? "?force=true" : stage === "quick" ? "?stage=quick" : ""}`,
      { signal, pinHash: force ? storedPin() : undefined },
    ),
  readNews: (url: string, signal?: AbortSignal) =>
    request<NewsReadResponse>(`/api/news/read?url=${encodeURIComponent(url)}`, { signal }),
  summarizeNews: (url: string, signal?: AbortSignal) =>
    request<NewsSummaryResponse>(`/api/news/summary?url=${encodeURIComponent(url)}`, { signal, pinHash: storedPin() }),
  getFinancials: (code: string, force = false, signal?: AbortSignal) =>
    request<FinancialResponse>(
      `/api/stocks/${encodeURIComponent(code)}/financials${force ? "?force=true" : ""}`,
      { signal, pinHash: force ? storedPin() : undefined },
    ),
  getMarketSnapshot: (market: MarketScope, force = false, signal?: AbortSignal) =>
    request<MarketSnapshotResponse>(`/api/market?market=${market}${force ? "&force=true" : ""}`, { signal }),
  getChart: (code: string, preset: ChartPreset, range: ChartRange, signal?: AbortSignal) =>
    request<ChartAnalysisResponse>(
      `/api/stocks/${encodeURIComponent(code)}/chart?preset=${preset}&range=${range}`,
      { signal },
    ),
  getQuotes: (codes: string[], signal?: AbortSignal) =>
    request<QuotesResponse>(`/api/stocks/quotes?codes=${codes.map(encodeURIComponent).join(",")}`, { signal }),
  getInvestors: (code: string, signal?: AbortSignal) =>
    request<InvestorFlowResponse>(`/api/stocks/${encodeURIComponent(code)}/investors`, { signal }),
  getOverview: (code: string, force = false, signal?: AbortSignal) =>
    request<StockOverviewResponse>(`/api/stocks/${encodeURIComponent(code)}/overview${force ? "?force=true" : ""}`, { signal }),
  getChartAi: (code: string, signal?: AbortSignal) =>
    request<ChartAiResponse>(`/api/stocks/${encodeURIComponent(code)}/chart/ai`, { signal, pinHash: storedPin() }),
  /** [공시·테마 레이더] */
  getRadarDart: (day: RadarDay, signal?: AbortSignal) => request<RadarDartResponse>(`/api/radar/dart?day=${day}`, { signal }),
  getRadarNews: (force = false, signal?: AbortSignal) =>
    request<RadarNewsResponse>(`/api/radar/news${force ? "?force=true" : ""}`, { signal }),
  getRadarGrowth: (signal?: AbortSignal) => request<HighGrowthResponse>("/api/radar/growth", { signal }),
  /** [급등 장대양봉] codes: 함께 확인할 관심종목 */
  getSurge: (codes: string[], signal?: AbortSignal) =>
    request<SurgeResponse>(`/api/surge?codes=${codes.map(encodeURIComponent).join(",")}`, { signal }),
  getSurgeReasons: (codes: string[], signal?: AbortSignal) =>
    request<SurgeReasonsResponse>(`/api/surge/reasons?codes=${codes.map(encodeURIComponent).join(",")}`, {
      signal,
      pinHash: storedPin(),
    }),
  /** [테마 순위] today: 실시간(2분 캐시) · prev: 저장된 지난 거래일 마감 */
  getThemeRank: (day: ThemeRankDay, force = false, signal?: AbortSignal) =>
    request<ThemeRankResponse>(`/api/themes/rank?day=${day}${force ? "&force=true" : ""}`, { signal }),
  /** [오늘의 후보] 저장된 가장 최근 감별 결과 */
  getScreener: (signal?: AbortSignal) => request<ScreenerResponse>("/api/screener", { signal }),
  /** [새 기능 공지] 최근 7일 공지 (본 것 거르기는 화면에서) */
  getNotices: (signal?: AbortSignal) => request<ReleaseNotesResponse>("/api/notices", { signal }),
};
