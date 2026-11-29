import type {
  ApiErrorBody,
  BriefingTodayResponse,
  ChartAiResponse,
  ChartAnalysisResponse,
  ChartPreset,
  FinancialResponse,
  HeatmapMarketFilter,
  HeatmapResponse,
  NewsReadResponse,
  NewsSummaryResponse,
  SearchResponse,
  StockIssueResponse,
  WatchlistResponse,
} from "@/types";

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
  removeWatchlist: (pinHash: string, stock_code: string) =>
    request<WatchlistResponse>(`/api/watchlist?code=${encodeURIComponent(stock_code)}`, {
      method: "DELETE",
      pinHash,
    }),
  getIssue: (code: string, force = false, signal?: AbortSignal) =>
    request<StockIssueResponse>(
      `/api/stocks/${encodeURIComponent(code)}/issue${force ? "?force=true" : ""}`,
      { signal },
    ),
  readNews: (url: string, signal?: AbortSignal) =>
    request<NewsReadResponse>(`/api/news/read?url=${encodeURIComponent(url)}`, { signal }),
  summarizeNews: (url: string, signal?: AbortSignal) =>
    request<NewsSummaryResponse>(`/api/news/summary?url=${encodeURIComponent(url)}`, { signal }),
  getFinancials: (code: string, force = false, signal?: AbortSignal) =>
    request<FinancialResponse>(
      `/api/stocks/${encodeURIComponent(code)}/financials${force ? "?force=true" : ""}`,
      { signal },
    ),
  getHeatmap: (market: HeatmapMarketFilter, force = false, signal?: AbortSignal) =>
    request<HeatmapResponse>(`/api/heatmap?market=${market}${force ? "&force=true" : ""}`, { signal }),
  getChart: (code: string, preset: ChartPreset, signal?: AbortSignal) =>
    request<ChartAnalysisResponse>(`/api/stocks/${encodeURIComponent(code)}/chart?preset=${preset}`, { signal }),
  getChartAi: (code: string, signal?: AbortSignal) =>
    request<ChartAiResponse>(`/api/stocks/${encodeURIComponent(code)}/chart/ai`, { signal }),
};
