import "server-only";
import type {
  MarketLightResult,
  OhlcvBar,
  ScoreParts,
  ScreenerFunnel,
  ScreenerNews,
  ScreenerPick,
  ScreenerResponse,
  ScreenerRun,
  ThemeFlowItem,
  ThemeStage,
  ThemeTag,
} from "@/types";
import { THEME_STAGE_LABEL } from "@/types";
import { kstDate } from "@/lib/time/kst";
import { round1 } from "@/lib/math";
import { mapLimit } from "@/lib/async/mapLimit";
import { fetchDailyBars, fetchTopListQuotes, isPlainStock, type MobileStockQuote } from "@/lib/adapters/marketData";
import { fetchIndexDays, type IndexCode } from "@/lib/adapters/marketIndex";
import { fetchFinancialReports, lookupCorpCode } from "@/lib/adapters/opendart";
import { DartCircuitOpenError, DartRateLimiter, dartLimitedJson } from "@/lib/adapters/dartRateLimiter";
import { dartApiKey, geminiApiKeys } from "@/lib/adapters/env";
import { DART_NO_DATA } from "@/lib/adapters/dartCommon";
import { resolveOriginalUrls, searchNews } from "@/lib/adapters/googleNews";
import { explainScreener } from "@/lib/adapters/gemini";
import { getStock } from "@/lib/repo/stocks";
import { replaceThemeMemberships, themesForCodes } from "@/lib/repo/themes";
import { fetchThemeMemberships } from "@/lib/adapters/naverThemes";
import {
  fundamentalsHealth,
  readDailyQuotes,
  readFundamentals,
  readPendingPicks,
  readRun,
  readThemeStats,
  replacePicks,
  saveDailyQuotes,
  saveRun,
  saveThemeFlow,
  saveThemeStats,
  shiftDate,
  updatePick,
  type PickRow,
  type ThemeFlowRow,
} from "@/lib/repo/screener";
import {
  THEME_MIN_HISTORY,
  THEME_STAGE_POINTS,
  classifyThemeStage,
  rankThemeDays,
  themeDayStat,
  type ThemeDayStat,
} from "@/lib/analysis/themeFlow";
import { MAX_PICKS, indexFacts, judgeMarketLight, type IndexDay } from "@/lib/analysis/marketLight";
import {
  CHART_DAYS,
  DISCLOSURE_DAYS,
  STAGE1_PER_THEME,
  STAGE1_TOP,
  STAGE3_TOP,
  buildPickFacts,
  chartCut,
  chartFacts,
  chartParts,
  codeCautions,
  disclosureCut,
  growthPoints,
  quarterVerdict,
  quoteCut,
  selectPicks,
  stage1Parts,
  sumParts,
  type ChartFacts,
  type FactInput,
  type Fundamental,
  type UniverseQuote,
} from "@/lib/analysis/screenerRules";
import { pickCompanyNews } from "@/lib/analysis/noiseNews";
import { benchReturn, pickReturns } from "@/lib/analysis/pickReturns";
import { stockNames } from "@/lib/analysis/stockAliases";
import { isFinalTradeDate } from "@/lib/analysis/themeRank";
import { buildQuarterIncome, normalizeAnnualReports } from "@/lib/analysis/financialSignal";
import { sectorMap } from "./sector";

/**
 * [오늘의 후보] 종목 감별기 — 평일 저녁 배치(scripts/run-screener.ts)가 만들고, 화면은 저장된 결과만 읽습니다.
 *
 *  recordMarketDay : 테마 종목 응답(시세 포함) + 거래·상승 상위 목록 → 전 종목 마감 시세·테마 하루 성적·단계 저장
 *  runScreener     : 신호등 → 0단계 지뢰 컷 → 1단계 점수 → 2단계 일봉 → 3단계 DART → 최종 선택 → 뉴스 → Gemini 1회
 *  fillPickReturns : 3·5거래일이 지난 후보의 정규장 일봉 수익률 채우기
 *  recheckOvernight: (아침) 어제 후보에 밤사이 악재 공시가 나왔는지 다시 확인
 */

const HISTORY_CALENDAR_DAYS = 30;
const CHART_CONCURRENCY = 4;
const NEWS_PER_PICK = 5;
const THEME_FLOW_SHOWN = 10;
const PENDING_DAYS = 40;

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

// ─────────────────────────────────────────────────────────────
// 1) 전 종목 마감 시세 + 테마 하루 성적
// ─────────────────────────────────────────────────────────────

export interface MarketDayInput {
  quotes: Map<string, MobileStockQuote>;
  members: { theme: ThemeTag; quotes: MobileStockQuote[] }[];
}

export interface MarketDayResult {
  trade_date: string;
  universe: UniverseQuote[];
  summary: string;
}

const toUniverse = (q: MobileStockQuote): UniverseQuote => ({
  stock_code: q.stock_code,
  stock_name: q.stock_name,
  market: q.market,
  close: q.close,
  change_pct: q.change_pct,
  volume: q.volume,
  trading_value: q.trading_value,
  market_cap: q.market_cap,
  trade_stopped: q.trade_stopped,
});

/** 테마 기록(오래된 → 최근)으로 그날 테마별 단계 */
function themeFlowRows(today: ThemeDayStat[], history: ThemeDayStat[]): ThemeFlowRow[] {
  const byTheme = new Map<string, ThemeDayStat[]>();
  for (const h of history) {
    const list = byTheme.get(h.theme_no) ?? [];
    list.push(h);
    byTheme.set(h.theme_no, list);
  }
  return today.map((t) => {
    const past = (byTheme.get(t.theme_no) ?? []).filter((h) => h.trade_date < t.trade_date).slice(-10);
    const r = classifyThemeStage([...past, t]);
    return {
      trade_date: t.trade_date,
      theme_no: t.theme_no,
      theme_name: t.theme_name,
      stage: r.stage,
      streak_days: r.streak_days,
      top_days_5d: r.top_days_5d,
      cum_change_5d: r.cum_change_5d,
      tv_ratio: t.tv_ratio,
      score: t.score,
      rank: t.rank,
    };
  });
}

/**
 * 장 마감 값이 확정된 뒤(지난 거래일이거나 20:05 이후)에만 저장합니다.
 * 아침 08:00 부터는 넥스트레이드 프리마켓 값이 섞일 수 있어 그 시각의 목록은 쓰지 않습니다.
 */
export async function recordMarketDay(input: MarketDayInput, now = new Date()): Promise<MarketDayResult | null> {
  const all = new Map(input.quotes);
  let topFailed = 0;
  try {
    const top = await fetchTopListQuotes();
    topFailed = top.failed;
    for (const q of top.quotes) if (!all.has(q.stock_code)) all.set(q.stock_code, q);
  } catch {
    topFailed = 4;
  }
  const tradeDate = [...all.values()].reduce((d, q) => (q.trade_date > d ? q.trade_date : d), "");
  if (!tradeDate || !isFinalTradeDate(tradeDate, now)) return null;

  const sameDay = (q: MobileStockQuote) => q.trade_date === tradeDate || q.trade_stopped;
  const universe = [...all.values()].filter(sameDay).map(toUniverse);
  await saveDailyQuotes(tradeDate, universe);

  const stats = input.members.map((m) => themeDayStat(tradeDate, m.theme, m.quotes.filter((q) => q.trade_date === tradeDate)));
  const history = await readThemeStats(shiftDate(tradeDate, -HISTORY_CALENDAR_DAYS), shiftDate(tradeDate, -1));
  const tvHistory = new Map<string, number[]>();
  for (const h of history) {
    const list = tvHistory.get(h.theme_no) ?? [];
    list.push(h.trading_value);
    tvHistory.set(h.theme_no, list);
  }
  const ranked = rankThemeDays(stats, tvHistory);
  await saveThemeStats(ranked);
  const flow = themeFlowRows(ranked, history);
  await saveThemeFlow(flow);

  const days = new Set(history.map((h) => h.trade_date)).size + 1;
  const top = flow
    .filter((f) => f.rank !== null)
    .sort((a, b) => a.rank! - b.rank!)
    .slice(0, 3)
    .map((f) => `${f.theme_name}(${THEME_STAGE_LABEL[f.stage]})`)
    .join(", ");
  return {
    trade_date: tradeDate,
    universe,
    summary: `${tradeDate} 종목 ${universe.length}개 · 테마 ${ranked.length}개 저장, 기록 ${days}거래일${top ? ` · 상위 ${top}` : ""}${topFailed ? ` (보충 목록 ${topFailed}개 실패)` : ""}`,
  };
}

/**
 * [저녁 작업] 네이버 테마 소속표 + 소속 종목 시세를 한 번에 받아(약 270회) 소속표를 바꾸고 그날 시세·테마 성적을 저장.
 * 장 마감 확정 전이면 소속표만 바꾸고 market 은 null.
 */
export async function collectMarketDay(now = new Date()): Promise<{ themes: string; market: MarketDayResult | null }> {
  const fetched = await fetchThemeMemberships();
  await replaceThemeMemberships(fetched.rows);
  const themes = `테마 ${fetched.themes}개 · 소속 ${fetched.rows.length}건 · 종목 ${fetched.quotes.size}개${fetched.failed ? ` (테마 ${fetched.failed}개 실패)` : ""}`;
  const market = await recordMarketDay({ quotes: fetched.quotes, members: fetched.members }, now);
  return { themes, market };
}

// ─────────────────────────────────────────────────────────────
// 2) 감별
// ─────────────────────────────────────────────────────────────

interface ThemeView {
  tag: ThemeTag;
  stage: ThemeStage;
  streak_days: number;
  score: number | null;
}

interface Working {
  quote: UniverseQuote;
  theme: ThemeView | null;
  fundamental?: Fundamental;
  parts: Partial<ScoreParts>;
  chart?: ChartFacts;
  bars?: OhlcvBar[];
  annual: { base_year: number; growth_pct: number | null; loss: boolean } | null;
  quarter_yoy: number | null;
}

const score = (w: Working) => sumParts(w.parts);

async function marketLight(tradeDate: string, notices: string[]): Promise<MarketLightResult> {
  const codes: IndexCode[] = ["KOSPI", "KOSDAQ"];
  const settled = await Promise.allSettled(codes.map((c) => fetchIndexDays(c)));
  const facts = [];
  for (const [i, r] of settled.entries()) {
    if (r.status !== "fulfilled") {
      notices.push(`${codes[i] === "KOSPI" ? "코스피" : "코스닥"} 지수를 받지 못했어요.`);
      continue;
    }
    const f = indexFacts(codes[i] === "KOSPI" ? "코스피" : "코스닥", r.value.filter((d) => d.date <= tradeDate));
    if (f) facts.push(f);
  }
  return judgeMarketLight(facts);
}

/** DART 최근 N일 공시 제목 (100건씩 최대 3쪽) */
async function recentDisclosures(limiter: DartRateLimiter, key: string, corpCode: string, endDate: string, days: number) {
  const ymd = (d: string) => d.replace(/-/g, "");
  const out: { report_nm: string; rcept_dt: string }[] = [];
  for (let page = 1; page <= 3; page++) {
    const json = await dartLimitedJson(limiter, key, "list.json", {
      corp_code: corpCode,
      bgn_de: ymd(shiftDate(endDate, -(days - 1))),
      end_de: ymd(shiftDate(endDate, 1)),
      page_no: String(page),
      page_count: "100",
    });
    if (json.status === DART_NO_DATA) break;
    const list = (json.list ?? []) as { report_nm?: string; rcept_dt?: string }[];
    for (const d of list) if (d.report_nm) out.push({ report_nm: String(d.report_nm), rcept_dt: String(d.rcept_dt ?? "") });
    const totalPage = Number((json as { total_page?: unknown }).total_page) || 1;
    if (page >= totalPage) break;
  }
  return out;
}

async function corpCodeOf(code: string): Promise<string | null> {
  const s = await getStock(code).catch(() => null);
  if (s?.corp_code) return s.corp_code;
  return lookupCorpCode(code).catch(() => null);
}

export interface RunOptions {
  force?: boolean;
  /** 이미 받아 둔 전 종목 시세 (없으면 DB 에서 읽음) */
  universe?: UniverseQuote[];
  now?: Date;
}

export async function runScreener(tradeDate: string, opts: RunOptions = {}): Promise<string> {
  const now = opts.now ?? new Date();
  if (!opts.force) {
    const existing = await readRun(tradeDate);
    if (existing) return `건너뜀 (${tradeDate} 결과가 이미 있어요)`;
  }
  const notices: string[] = [];
  const universe = opts.universe ?? (await readDailyQuotes(tradeDate));
  if (!universe.length) throw new Error(`${tradeDate} 전 종목 시세가 없어요. 테마 수집이 먼저 돌아야 해요.`);

  // 시장 신호등
  const light = await marketLight(tradeDate, notices);
  const maxPicks = MAX_PICKS[light.light];

  // 테마 흐름 (오늘 포함 최근 기록)
  const history = await readThemeStats(shiftDate(tradeDate, -HISTORY_CALENDAR_DAYS), tradeDate);
  const todayStats = history.filter((h) => h.trade_date === tradeDate);
  const flowRows = themeFlowRows(todayStats, history);
  const flowByNo = new Map(flowRows.map((f) => [f.theme_no, f]));
  const historyDays = new Set(history.map((h) => h.trade_date)).size;
  if (historyDays < THEME_MIN_HISTORY) {
    notices.push(`테마 기록이 ${historyDays}거래일치라 아직 단계를 판정하지 않아요. ${THEME_MIN_HISTORY}거래일부터 판정해요.`);
  }

  // 종목별 대표 테마: 단계 점수가 가장 높은 테마 (같으면 그날 테마 점수)
  const codes = universe.map((q) => q.stock_code);
  const themesOf = await themesForCodes(codes);
  const themeView = (tag: ThemeTag): ThemeView => {
    const f = flowByNo.get(tag.theme_no);
    return { tag, stage: f?.stage ?? "NONE", streak_days: f?.streak_days ?? 0, score: f?.score ?? null };
  };
  const primaryTheme = (code: string): ThemeView | null => {
    const views = (themesOf.get(code) ?? []).map(themeView);
    views.sort((a, b) => THEME_STAGE_POINTS[b.stage] - THEME_STAGE_POINTS[a.stage] || (b.score ?? -1) - (a.score ?? -1));
    return views[0] ?? null;
  };
  // 테마별 그날 가장 많이 오른 종목의 등락률 (후발주 판정용)
  const byCode = new Map(universe.map((q) => [q.stock_code, q]));
  const leaderChange = new Map<string, number>();
  for (const [code, tags] of themesOf) {
    const q = byCode.get(code);
    if (!q) continue;
    for (const t of tags) leaderChange.set(t.theme_no, Math.max(leaderChange.get(t.theme_no) ?? -Infinity, q.change_pct));
  }

  // 실적표 상태
  const health = await fundamentalsHealth();
  const staleFund = !health.updated_at || Date.now() - Date.parse(health.updated_at) > 120 * 86_400_000;
  if (health.count < 1000 || staleFund) {
    notices.push("연간 실적표가 아직 준비되지 않았어요. 실적은 상위 후보만 DART 에서 직접 확인했어요.");
  }
  const fundamentals = await readFundamentals(codes);

  // 0단계 지뢰 컷
  const funnel: ScreenerFunnel = { universe: universe.length, after_cut: 0, stage1: 0, stage2: 0, stage3: 0, picked: 0 };
  const passed: Working[] = [];
  for (const q of universe) {
    const f = fundamentals.get(q.stock_code);
    if (quoteCut(q, f, isPlainStock(q.stock_name))) continue;
    passed.push({
      quote: q,
      theme: primaryTheme(q.stock_code),
      fundamental: f,
      parts: {},
      annual: f ? { base_year: f.base_year, growth_pct: f.op_growth_pct, loss: f.loss_latest } : null,
      quarter_yoy: null,
    });
  }
  funnel.after_cut = passed.length;

  // 1단계 가벼운 점수 → 상위 STAGE1_TOP (대표 테마당 STAGE1_PER_THEME)
  const p1 = stage1Parts(passed.map((w) => ({ quote: w.quote, themeStage: w.theme?.stage ?? "NONE", fundamental: w.fundamental })));
  passed.forEach((w, i) => (w.parts = { ...p1[i] }));
  passed.sort((a, b) => score(b) - score(a) || b.quote.trading_value - a.quote.trading_value);
  const perTheme1 = new Map<string, number>();
  const stage1: Working[] = [];
  for (const w of passed) {
    if (stage1.length >= STAGE1_TOP) break;
    const t = w.theme?.tag.theme_no;
    if (t && (perTheme1.get(t) ?? 0) >= STAGE1_PER_THEME) continue;
    if (t) perTheme1.set(t, (perTheme1.get(t) ?? 0) + 1);
    stage1.push(w);
  }
  funnel.stage1 = stage1.length;

  // 2단계 일봉 (정규장)
  let chartMissing = 0;
  const charted = await mapLimit(stage1, CHART_CONCURRENCY, async (w) => {
    try {
      const { bars } = await fetchDailyBars(w.quote.stock_code, w.quote.market, Math.round(CHART_DAYS * 1.6));
      const f = chartFacts(bars, tradeDate);
      if (!f) {
        chartMissing++;
        return null;
      }
      if (chartCut(f)) return null;
      w.chart = f;
      w.bars = bars;
      w.parts = { ...w.parts, ...chartParts(f) };
      return w;
    } catch {
      chartMissing++;
      return null;
    }
  });
  const stage2 = charted.filter((w): w is Working => !!w).sort((a, b) => score(b) - score(a));
  funnel.stage2 = stage2.length;
  if (chartMissing) notices.push(`${chartMissing}종목은 그날 일봉을 받지 못해 뺐어요.`);

  // 3단계 DART: 최근 180일 악재 공시 + 분기(필요하면 연간) 실적
  const key = dartApiKey();
  const stage3: Working[] = [];
  if (!key) {
    notices.push("DART 키가 없어 공시·분기 실적 확인을 건너뛰었어요. 실적 자료가 있는 종목만 남겼어요.");
    for (const w of stage2.slice(0, STAGE3_TOP)) if (w.annual) stage3.push(w);
  } else {
    const limiter = new DartRateLimiter({ concurrency: 2, minIntervalMs: 300 });
    let blocked = false;
    let unchecked = 0;
    for (const w of stage2.slice(0, STAGE3_TOP)) {
      if (blocked) {
        unchecked++;
        continue;
      }
      try {
        const corp = await corpCodeOf(w.quote.stock_code);
        if (!corp) {
          unchecked++;
          continue;
        }
        const list = await recentDisclosures(limiter, key, corp, tradeDate, DISCLOSURE_DAYS);
        if (disclosureCut(list)) continue;
        const reports = await fetchFinancialReports(corp).catch(() => null);
        if (reports) {
          const annualRows = normalizeAnnualReports(reports.annualReports);
          if (!w.annual) {
            const last = annualRows[annualRows.length - 1];
            const prev = annualRows[annualRows.length - 2];
            if (last && last.operating_income !== null) {
              const cur = last.operating_income;
              const growth = prev?.operating_income && prev.operating_income > 0 && cur > 0 ? round1(((cur - prev.operating_income) / prev.operating_income) * 100) : null;
              w.annual = { base_year: Number(last.period), growth_pct: growth, loss: cur <= 0 };
              if (cur <= 0) continue;
              w.parts.annual_growth = growthPoints(growth, true);
            }
          }
          const q = buildQuarterIncome(reports.quarterHistory, annualRows).pop();
          const v = quarterVerdict(q?.operating_income ?? null, q?.prev_operating_income ?? null);
          if (v.cut) continue;
          w.quarter_yoy = v.yoy;
          w.parts.quarter_growth = v.points;
        }
        if (!w.annual) continue; // 실적 자료가 전혀 없는 종목(신규 상장 등)은 제외
        stage3.push(w);
      } catch (err) {
        if (err instanceof DartCircuitOpenError) {
          blocked = true;
          unchecked++;
          notices.push("DART 가 요청 제한 신호를 보내 나머지 종목의 공시 확인을 멈췄어요. 확인 못 한 종목은 뺐어요.");
        } else {
          unchecked++;
        }
      }
    }
    if (unchecked && !blocked) notices.push(`${unchecked}종목은 공시를 확인하지 못해 뺐어요.`);
  }
  funnel.stage3 = stage3.length;

  // 최종 선택
  const finals = stage3.map((w) => ({
    w,
    stock_code: w.quote.stock_code,
    change_pct: w.chart!.change_pct,
    score: score(w),
    earnings_points: (w.parts.annual_growth ?? 0) + (w.parts.quarter_growth ?? 0),
    primary_theme_no: w.theme?.tag.theme_no ?? null,
    theme_leader_change: w.theme ? (leaderChange.get(w.theme.tag.theme_no) ?? null) : null,
  }));
  const chosen = selectPicks(finals, maxPicks);
  funnel.picked = chosen.length;

  // 뉴스 (뽑힌 종목만)
  const sectors = await sectorMap(chosen.map((c) => c.stock_code));
  const newsOf = new Map<string, ScreenerNews[]>();
  await mapLimit(chosen, 3, async (c) => {
    try {
      const names = stockNames(c.stock_code, c.w.quote.stock_name);
      const picked = pickCompanyNews(await searchNews(names, 20), names, now.getTime(), NEWS_PER_PICK);
      const resolved = await resolveOriginalUrls(picked).catch(() => picked);
      newsOf.set(
        c.stock_code,
        resolved.map((n) => ({ title: n.title, press: n.press, published_at: n.published_at, url: n.url })),
      );
    } catch {
      newsOf.set(c.stock_code, []);
    }
  });

  // 카드 + 사실 문장
  const cards = chosen.map((c, i) => {
    const w = c.w;
    const fact: FactInput = {
      quote: w.quote,
      chart: w.chart!,
      theme: w.theme ? { theme_name: w.theme.tag.theme_name, stage: w.theme.stage, streak_days: w.theme.streak_days } : null,
      annual: w.annual,
      quarter_yoy: w.quarter_yoy,
      score: c.score,
    };
    const full: ScoreParts = {
      trading_value: 0, turnover: 0, change_band: 0, theme: 0, annual_growth: 0, quarter_growth: 0, volume: 0, disparity: 0, shadow: 0, alignment: 0,
      ...w.parts,
    };
    const pick: ScreenerPick = {
      rank: i + 1,
      slot: c.slot,
      stock_code: c.stock_code,
      stock_name: w.quote.stock_name,
      market: w.quote.market,
      custom_sector: sectors.get(c.stock_code) ?? "기타",
      close: w.chart!.close,
      change_pct: w.chart!.change_pct,
      trading_value: w.quote.trading_value,
      market_cap: w.quote.market_cap,
      theme: w.theme ? { theme_no: w.theme.tag.theme_no, theme_name: w.theme.tag.theme_name, stage: w.theme.stage, streak_days: w.theme.streak_days } : null,
      score: c.score,
      score_parts: full,
      facts: buildPickFacts(fact),
      reason: null,
      cautions: codeCautions(fact, light.light),
      cautions_ai: false,
      news: newsOf.get(c.stock_code) ?? [],
    };
    return pick;
  });

  // 테마 흐름 (점수 상위 + 이탈 테마 일부)
  const nameOf = (code: string) => byCode.get(code)?.stock_name ?? code;
  const statByNo = new Map(todayStats.map((s) => [s.theme_no, s]));
  const toFlowItem = (f: ThemeFlowRow): ThemeFlowItem => {
    const s = statByNo.get(f.theme_no);
    return {
      theme_no: f.theme_no,
      theme_name: f.theme_name,
      stage: f.stage,
      streak_days: f.streak_days,
      rank: f.rank,
      score: f.score,
      rise_ratio: s?.rise_ratio ?? 0,
      median_change_pct: s?.median_change_pct ?? 0,
      cum_change_5d: f.cum_change_5d,
      tv_ratio: f.tv_ratio,
      leaders: (s?.leader_codes ?? []).map((code) => ({ stock_code: code, stock_name: nameOf(code) })),
    };
  };
  const ranked = flowRows.filter((f) => f.rank !== null).sort((a, b) => a.rank! - b.rank!);
  const themeFlow = [
    ...ranked.slice(0, THEME_FLOW_SHOWN),
    ...flowRows.filter((f) => f.stage === "EXIT").sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).slice(0, 3),
  ].map(toFlowItem);

  // AI (1회). 실패해도 코드 문장으로 저장
  let flow_summary: string | null = null;
  let emerging: string[] = [];
  let ai_generated = false;
  if (cards.length && geminiApiKeys().length) {
    const themeFacts = themeFlow.map(
      (t) =>
        `${t.theme_name}: ${THEME_STAGE_LABEL[t.stage]}${t.rank ? `, 오늘 ${t.rank}위` : ""}${t.streak_days ? `, 상위권 ${t.streak_days}일째` : ""}, 상승 비율 ${Math.round(t.rise_ratio * 100)}%, 중앙값 등락률 ${t.median_change_pct}%${t.cum_change_5d !== null ? `, 5일 누적 ${t.cum_change_5d}%` : ""}${t.tv_ratio !== null ? `, 거래대금 평소의 ${t.tv_ratio}배` : ""}`,
    );
    try {
      const ai = await explainScreener({
        tradeDate,
        marketFacts: [`신호등 ${light.light}`, ...light.reasons],
        themeFacts,
        themeNames: todayStats.map((s) => s.theme_name),
        items: cards.map((c, i) => ({
          index: i + 1,
          stockName: c.stock_name,
          facts: c.facts,
          news: c.news.map((n) => ({ title: n.title, press: n.press, date: kstDate(new Date(n.published_at)) })),
        })),
      });
      flow_summary = ai.flow_summary;
      emerging = ai.emerging_keywords;
      cards.forEach((c, i) => {
        const r = ai.items.get(i + 1);
        if (!r) return;
        c.reason = r.reason;
        if (r.cautions.length) {
          c.cautions = r.cautions;
          c.cautions_ai = true;
        }
      });
      ai_generated = true;
    } catch (err) {
      notices.push("AI 설명을 만들지 못해 코드가 정리한 근거만 보여 드려요.");
      console.warn("[screener] Gemini 실패", errText(err));
    }
  }

  const run: ScreenerRun = {
    trade_date: tradeDate,
    market: light,
    max_picks: maxPicks,
    theme_flow: themeFlow,
    theme_history_days: historyDays,
    picks: cards,
    funnel,
    flow_summary,
    emerging_keywords: emerging,
    ai_generated,
    notices,
    created_at: now.toISOString(),
  };
  await saveRun(run);
  await replacePicks(
    tradeDate,
    chosen.map((c, i) => ({
      trade_date: tradeDate,
      stock_code: c.stock_code,
      stock_name: c.w.quote.stock_name,
      market: c.w.quote.market,
      rank: i + 1,
      slot: c.slot,
      primary_theme_no: c.primary_theme_no,
      theme_stage: c.w.theme?.stage ?? null,
      theme_ready: historyDays >= THEME_MIN_HISTORY,
      score: c.score,
      score_parts: cards[i].score_parts as unknown as Record<string, number>,
      market_light: light.light,
      entry_close: c.w.chart!.close,
    })),
  );
  return `${tradeDate} 신호등 ${light.light} · 전체 ${funnel.universe} → 컷 ${funnel.after_cut} → 1단계 ${funnel.stage1} → 차트 ${funnel.stage2} → 공시·실적 ${funnel.stage3} → 후보 ${funnel.picked}개${ai_generated ? " (AI 설명 포함)" : ""}`;
}

// ─────────────────────────────────────────────────────────────
// 3) 사후 검증 수익률
// ─────────────────────────────────────────────────────────────

export async function fillPickReturns(now = new Date()): Promise<string> {
  const pending = await readPendingPicks(shiftDate(kstDate(now), -PENDING_DAYS));
  if (!pending.length) return "검증할 후보 없음";
  const index = new Map<IndexCode, IndexDay[]>();
  for (const c of ["KOSPI", "KOSDAQ"] as IndexCode[]) {
    try {
      index.set(c, await fetchIndexDays(c));
    } catch {
      /* 지수를 못 받으면 비교 수익률만 비워 둠 */
    }
  }
  const calendar = (index.get("KOSPI") ?? index.get("KOSDAQ") ?? []).map((d) => d.date);
  let filled = 0;
  for (const p of pending) {
    // 거래일 달력을 모르면(지수 실패) 일봉 날짜로 셈
    const after = calendar.filter((d) => d > p.trade_date).length;
    if (calendar.length && (after < 3 || (after < 5 && p.filled_3d_at))) continue;
    try {
      const { bars } = await fetchDailyBars(p.stock_code, p.market, 60);
      const r = pickReturns(bars, p.trade_date, p.entry_close);
      const bench = index.get(p.market === "KOSPI" ? "KOSPI" : "KOSDAQ") ?? [];
      const row: PickRow = { ...p, ...r };
      const at = now.toISOString();
      if (r.close_3d !== null) {
        row.bench_ret_3d = benchReturn(bench, p.trade_date, 3);
        row.filled_3d_at ??= at;
      }
      if (r.close_5d !== null) {
        row.bench_ret_5d = benchReturn(bench, p.trade_date, 5);
        row.filled_5d_at = at;
      }
      if (r.close_3d !== null) {
        await updatePick(row);
        filled++;
      }
    } catch {
      /* 다음 실행에서 다시 */
    }
  }
  return `검증 대기 ${pending.length}개 중 ${filled}개 채움`;
}

// ─────────────────────────────────────────────────────────────
// 4) 아침 재확인: 밤사이 악재 공시
// ─────────────────────────────────────────────────────────────

export async function recheckOvernight(now = new Date()): Promise<string> {
  const run = await readRun();
  const key = dartApiKey();
  if (!run || !run.picks.length) return "확인할 후보 없음";
  if (!key) return "DART 키가 없어 건너뜀";
  const limiter = new DartRateLimiter({ concurrency: 1, minIntervalMs: 400 });
  const today = kstDate(now);
  let flagged = 0;
  for (const p of run.picks) {
    try {
      const corp = await corpCodeOf(p.stock_code);
      if (!corp) continue;
      const list = (await recentDisclosures(limiter, key, corp, today, 3)).filter(
        (d) => d.rcept_dt.replace(/-/g, "") > run.trade_date.replace(/-/g, ""),
      );
      const why = disclosureCut(list);
      const line = why ? `장 마감 뒤 악재 공시가 나왔어요: ${why}` : null;
      if (line && !p.cautions.includes(line)) {
        p.cautions = [line, ...p.cautions].slice(0, 4);
        flagged++;
      }
    } catch (err) {
      if (err instanceof DartCircuitOpenError) break;
    }
  }
  if (flagged) {
    run.notices = [...run.notices, `밤사이 ${flagged}종목에 악재 공시가 나와 주의 문구를 붙였어요.`];
    await saveRun(run);
  }
  return `어제 후보 ${run.picks.length}개 확인, 악재 공시 ${flagged}개`;
}

// ─────────────────────────────────────────────────────────────
// 5) 화면용 읽기 (외부 호출 0회)
// ─────────────────────────────────────────────────────────────

export async function getScreener(): Promise<ScreenerResponse> {
  const run = await readRun();
  if (!run) {
    return { run: null, notices: ["아직 감별 결과가 없어요. 평일 저녁 장 마감 정리가 한 번 돌면 채워져요."] };
  }
  const notices: string[] = [];
  const age = (Date.parse(`${kstDate()}T00:00:00Z`) - Date.parse(`${run.trade_date}T00:00:00Z`)) / 86_400_000;
  if (age > 4) notices.push(`가장 최근 결과가 ${run.trade_date} 기준이에요. 저녁 정리 작업이 멈췄는지 확인이 필요해요.`);
  return { run, notices };
}
