import "server-only";
import type { InvestorFlowResponse } from "@/types";
import { assertStockCode } from "@/lib/repo/watchlist";
import { MarketDataError, fetchInvestorTrend } from "@/lib/adapters/marketData";
import { recentDays, summarizeFlow } from "@/lib/analysis/investorFlow";

/**
 * [Phase 7] 종목 상세 수급 칩: 최근 5거래일 외국인·기관 순매수 → 연속 일수 요약.
 * 서버 메모리 5분 보관 (실패한 결과는 1분만 보관해 같은 종목을 계속 두드리지 않음).
 * 받지 못하면 500 대신 days: [] + notices 로 내려 화면이 칩만 조용히 숨깁니다.
 */
export const INVESTOR_TTL_MS = 5 * 60_000;
const FAILED_TTL_MS = 60_000;

interface Entry {
  body: InvestorFlowResponse;
  at: number;
  ttl: number;
}

const g = globalThis as unknown as {
  __investorCache?: Map<string, Entry>;
  __investorInflight?: Map<string, Promise<InvestorFlowResponse>>;
};
const store: Map<string, Entry> = (g.__investorCache ??= new Map());
const inflight: Map<string, Promise<InvestorFlowResponse>> = (g.__investorInflight ??= new Map());

async function load(code: string): Promise<{ body: InvestorFlowResponse; ok: boolean }> {
  const now = new Date().toISOString();
  try {
    const days = recentDays(await fetchInvestorTrend(code));
    return {
      ok: true,
      body: {
        stock_code: code,
        days,
        foreign: summarizeFlow(days, "외국인"),
        institution: summarizeFlow(days, "기관"),
        updated_at: now,
        notices: [],
      },
    };
  } catch (err) {
    const reason = err instanceof MarketDataError ? err.message : "투자자 동향을 받지 못했어요.";
    return {
      ok: false,
      body: { stock_code: code, days: [], foreign: null, institution: null, updated_at: now, notices: [reason] },
    };
  }
}

export async function getInvestorFlow(rawCode: unknown): Promise<InvestorFlowResponse> {
  const code = assertStockCode(rawCode);
  const hit = store.get(code);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.body;

  let job = inflight.get(code);
  if (!job) {
    job = load(code)
      .then(({ body, ok }) => {
        store.set(code, { body, at: Date.now(), ttl: ok ? INVESTOR_TTL_MS : FAILED_TTL_MS });
        if (store.size > 500) store.delete(store.keys().next().value!);
        return body;
      })
      .finally(() => inflight.delete(code));
    inflight.set(code, job);
  }
  return job;
}
