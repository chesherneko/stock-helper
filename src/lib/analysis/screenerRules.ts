import type { MarketLight, MaAlignment, OhlcvBar, ScoreParts, ThemeStage } from "@/types";
import { MARKET_LIGHT_LABEL, THEME_STAGE_LABEL } from "@/types";
import { round1, round2 } from "@/lib/math";
import { formatKrwShort } from "@/lib/format/money";
import { maAlignment } from "./chartIndicators";
import { avgVolume } from "./candlePatterns";
import { matchDisclosureRule } from "./disclosureKeywords";
import { THEME_STAGE_POINTS } from "./themeFlow";

/**
 * [오늘의 후보] 종목 감별 규칙 — 100% 코드 (숫자 판단은 모두 여기서).
 * "오를 종목 맞히기"가 아니라 지뢰를 먼저 쳐내고 볼 만한 후보만 남기는 1차 감별기입니다.
 *
 * 단계 (뒤로 갈수록 무거운 조회, 소수 종목만)
 *  0) 지뢰 컷: 시세 목록 + 연간 실적표만으로 (외부 호출 0)
 *  1) 가벼운 점수 55점(거래 활력 25 + 테마 20 + 연간 실적 10)으로 상위 STAGE1_TOP 종목
 *  2) 일봉으로 차트 건전성 35점 + 과열 컷
 *  3) 상위 STAGE3_TOP 종목만 DART: 최근 180일 악재 공시 컷 + 분기 실적 10점
 *  최종 100점 MIN_FINAL_SCORE 미만은 뽑지 않고, 테마 쏠림·후발주 칸 규칙으로 최대 N개.
 */

export const CUT = {
  /** 거래대금 하한 (원) */
  MIN_TRADING_VALUE: 100e8,
  /** 시가총액 하한 (원) */
  MIN_MARKET_CAP: 1000e8,
  /** 이만큼(%) 이상 오른 종목은 상한가 근접 추격 위험으로 제외 */
  MAX_CHANGE_PCT: 20,
  /** 이만큼(%) 이하로 내린 종목 제외 */
  MIN_CHANGE_PCT: -3,
  /** 20일선 이격 상한 (%) */
  MAX_DISPARITY_PCT: 30,
  /** 5거래일 누적 상승 상한 (%) — 이미 많이 오른 설거지 구간 */
  MAX_CUM5_PCT: 40,
} as const;

export const STAGE1_TOP = 40;
export const STAGE1_PER_THEME = 8;
export const STAGE3_TOP = 15;
export const MIN_FINAL_SCORE = 60;
export const PICKS_PER_THEME = 2;
export const DISCLOSURE_DAYS = 180;
export const CHART_DAYS = 80;

export interface UniverseQuote {
  stock_code: string;
  stock_name: string;
  market: "KOSPI" | "KOSDAQ";
  close: number;
  change_pct: number;
  volume: number;
  trading_value: number;
  market_cap: number;
  trade_stopped: boolean;
}

export interface Fundamental {
  base_year: number;
  loss_latest: boolean;
  op_growth_pct: number | null;
}

/** 우선주·스팩·ETF·ETN·리츠 같은 "보통주가 아닌" 이름 */
const NOT_COMMON_RE = /우[A-C]?$|우\(전환\)$|스팩|리츠$|ETN|ETF|인버스|레버리지/;

export function isCommonStockName(name: string): boolean {
  return !NOT_COMMON_RE.test(name.trim());
}

/** 0단계 지뢰 컷. 걸리면 이유, 통과하면 null. 실적 자료가 없는 종목은 여기서 자르지 않음(3단계에서 직접 확인) */
export function quoteCut(q: UniverseQuote, f: Fundamental | undefined, plain = true): string | null {
  if (q.trade_stopped) return "거래정지";
  if (!plain || !isCommonStockName(q.stock_name)) return "보통주 아님";
  if (!(q.trading_value >= CUT.MIN_TRADING_VALUE)) return "거래대금 부족";
  if (!(q.market_cap >= CUT.MIN_MARKET_CAP)) return "시가총액 작음";
  if (q.change_pct >= CUT.MAX_CHANGE_PCT) return "상한가 근접";
  if (q.change_pct <= CUT.MIN_CHANGE_PCT) return "하락";
  if (f?.loss_latest) return "영업적자";
  return null;
}

/** 값들 중 x 의 백분위 (0~1, 같은 값은 절반) */
export function percentile(values: number[], x: number): number {
  if (values.length <= 1) return 1;
  let below = 0;
  let equal = 0;
  for (const v of values) {
    if (v < x) below++;
    else if (v === x) equal++;
  }
  return (below + Math.max(0, equal - 1) / 2) / (values.length - 1);
}

export function changeBandPoints(change: number): number {
  if (change >= 2 && change <= 12) return 5;
  if (change > 12 && change < CUT.MAX_CHANGE_PCT) return 2.5;
  if (change >= 0 && change < 2) return 1;
  return 0;
}

/** 증가율(%) → 0~10점. +30% 이상 만점. 흑자 전환(증가율 계산 불가, 흑자)은 5점 */
export function growthPoints(growthPct: number | null, profitable: boolean | null): number {
  if (profitable === false) return 0;
  if (growthPct === null) return profitable ? 5 : 0;
  if (growthPct >= 30) return 10;
  if (growthPct <= 0) return 0;
  return round1((growthPct / 30) * 10);
}

export interface Stage1Item {
  quote: UniverseQuote;
  themeStage: ThemeStage;
  fundamental?: Fundamental;
}

export type Stage1Parts = Pick<ScoreParts, "trading_value" | "turnover" | "change_band" | "theme" | "annual_growth">;

/** 1단계 점수(55점 만점) — 거래대금·회전율은 이 후보들 안에서의 백분위 */
export function stage1Parts(items: Stage1Item[]): Stage1Parts[] {
  const tvs = items.map((i) => i.quote.trading_value);
  const turns = items.map((i) => i.quote.trading_value / i.quote.market_cap);
  return items.map((i, k) => ({
    trading_value: round1(percentile(tvs, tvs[k]) * 10),
    turnover: round1(percentile(turns, turns[k]) * 10),
    change_band: changeBandPoints(i.quote.change_pct),
    theme: THEME_STAGE_POINTS[i.themeStage],
    annual_growth: i.fundamental ? growthPoints(i.fundamental.op_growth_pct, !i.fundamental.loss_latest) : 0,
  }));
}

export const sumParts = (p: Partial<ScoreParts>) => round1(Object.values(p).reduce((s, v) => s + (v ?? 0), 0));

// ─────────────────────────────────────────────────────────────
// 2단계: 차트 건전성 (일봉)
// ─────────────────────────────────────────────────────────────

export interface ChartFacts {
  date: string;
  open: number;
  close: number;
  /** 정규장 전일 대비 등락률 (%) */
  change_pct: number;
  /** 당일 거래량 ÷ 직전 20일 평균 */
  vol_ratio: number | null;
  /** 종가가 20일선보다 몇 % 위인지 */
  disparity_pct: number;
  /** 윗꼬리 ÷ 하루 변동폭 (0~1) */
  shadow_ratio: number;
  /** 5거래일 누적 등락률 (%) */
  cum5_pct: number;
  alignment: MaAlignment;
}

function sma(closes: number[], end: number, period: number): number | undefined {
  if (end - period + 1 < 0) return undefined;
  let s = 0;
  for (let i = end - period + 1; i <= end; i++) s += closes[i];
  return s / period;
}

/** 일봉(오래된 → 최근) → 차트 사실. 마지막 봉이 tradeDate 가 아니거나 25봉 미만이면 null */
export function chartFacts(bars: OhlcvBar[], tradeDate: string): ChartFacts | null {
  const i = bars.length - 1;
  if (i < 25 || bars[i].time !== tradeDate) return null;
  const b = bars[i];
  const prev = bars[i - 1];
  const closes = bars.map((x) => x.close);
  const ma20 = sma(closes, i, 20)!;
  const avg = avgVolume(bars, i, 20);
  const range = b.high - b.low;
  const upper = b.high - Math.max(b.open, b.close);
  return {
    date: b.time,
    open: b.open,
    close: b.close,
    change_pct: round2(((b.close - prev.close) / prev.close) * 100),
    vol_ratio: avg && avg > 0 ? round1(b.volume / avg) : null,
    disparity_pct: round1(((b.close - ma20) / ma20) * 100),
    shadow_ratio: range > 0 ? round2(upper / range) : 0,
    cum5_pct: round1(((b.close - bars[i - 5].close) / bars[i - 5].close) * 100),
    alignment: maAlignment([sma(closes, i, 5), ma20, sma(closes, i, 60)]).alignment,
  };
}

/** 2단계 컷 (정규장 종가로 등락률 다시 확인 포함) */
export function chartCut(f: ChartFacts): string | null {
  if (f.change_pct >= CUT.MAX_CHANGE_PCT) return "상한가 근접";
  if (f.change_pct <= CUT.MIN_CHANGE_PCT) return "하락";
  if (f.disparity_pct >= CUT.MAX_DISPARITY_PCT) return "20일선 이격 과열";
  if (f.cum5_pct >= CUT.MAX_CUM5_PCT) return "5일 급등 뒤";
  return null;
}

const lerp = (x: number, x0: number, x1: number, y0: number, y1: number) =>
  round1(y0 + ((Math.min(Math.max(x, Math.min(x0, x1)), Math.max(x0, x1)) - x0) / (x1 - x0)) * (y1 - y0));

export type ChartParts = Pick<ScoreParts, "volume" | "disparity" | "shadow" | "alignment">;

/** 2단계 점수(35점 만점) */
export function chartParts(f: ChartFacts): ChartParts {
  const r = f.vol_ratio;
  let volume = 0;
  if (r !== null) {
    if (r >= 10) volume = 0;
    else if (r >= 6) volume = 6; // 지나친 폭증은 단기 클라이맥스로 보고 절반
    else if (r >= 2) volume = 12;
    else volume = lerp(r, 1, 2, 0, 12);
  }
  const d = f.disparity_pct;
  const disparity = d < 0 ? 5 : d <= 10 ? 10 : lerp(d, 10, 15, 10, 0);
  const shadow = lerp(f.shadow_ratio, 0.25, 0.5, 7, 0);
  const alignment = f.alignment === "BULL" ? 6 : f.alignment === "MIXED" ? 3 : 0;
  return { volume, disparity, shadow, alignment };
}

// ─────────────────────────────────────────────────────────────
// 3단계: 공시·분기 실적
// ─────────────────────────────────────────────────────────────

/** 실제로 주식 수가 늘어나는 오버행 신호 (리픽싱·전환청구 등) */
const OVERHANG_RE = /전환가액의?조정|전환청구권행사|신주인수권행사|교환청구권행사/;

/** 최근 공시 목록 → 악재 공시가 있으면 이유. 공시 본문은 읽지 않고 제목만 봅니다 */
export function disclosureCut(list: { report_nm: string; rcept_dt: string }[]): string | null {
  for (const d of list) {
    const t = d.report_nm.replace(/\s+/g, "");
    if (OVERHANG_RE.test(t)) return `${d.report_nm.trim()} (${d.rcept_dt})`;
    const rule = matchDisclosureRule(d.report_nm);
    if (rule?.risk === "DANGER") return `${rule.keyword} 공시 (${d.rcept_dt})`;
  }
  return null;
}

/** 최근 분기 영업이익·전년 동기 → 컷 이유 또는 점수 */
export function quarterVerdict(op: number | null, prevOp: number | null): { cut: string | null; points: number; yoy: number | null } {
  if (op === null) return { cut: null, points: 0, yoy: null };
  if (op <= 0) return { cut: prevOp !== null && prevOp > 0 ? "최근 분기 적자 전환" : "최근 분기 영업적자", points: 0, yoy: null };
  const yoy = prevOp !== null && prevOp > 0 ? round1(((op - prevOp) / prevOp) * 100) : null;
  return { cut: null, points: growthPoints(yoy, true), yoy };
}

// ─────────────────────────────────────────────────────────────
// 최종 선택
// ─────────────────────────────────────────────────────────────

export interface FinalCandidate {
  stock_code: string;
  change_pct: number;
  score: number;
  /** 연간 + 분기 실적 점수 (20점 만점) */
  earnings_points: number;
  primary_theme_no: string | null;
  /** 같은 대표 테마 안에서 그날 가장 많이 오른 종목의 등락률 */
  theme_leader_change: number | null;
}

/** 후발주 칸: 대장주보다 덜 올랐고(+2~+8%) 실적 점수 10점 이상 */
export function isLaggard(c: FinalCandidate): boolean {
  return (
    c.change_pct >= 2 &&
    c.change_pct <= 8 &&
    c.earnings_points >= 10 &&
    c.theme_leader_change !== null &&
    c.change_pct < c.theme_leader_change
  );
}

/**
 * 점수 MIN_FINAL_SCORE 이상만, 대표 테마당 PICKS_PER_THEME 개까지, 후발주 칸(최대 5개면 2칸, 그보다 적으면 1칸)을 먼저 채운 뒤
 * 남은 칸을 점수순으로. 조건에 맞는 종목이 적으면 억지로 채우지 않습니다. 결과는 점수순.
 */
export function selectPicks<T extends FinalCandidate>(cands: T[], maxPicks: number): (T & { slot: "MAIN" | "LAGGARD" })[] {
  const eligible = cands.filter((c) => c.score >= MIN_FINAL_SCORE).sort((a, b) => b.score - a.score);
  const perTheme = new Map<string, number>();
  const picked: (T & { slot: "MAIN" | "LAGGARD" })[] = [];
  const room = (c: T) => !c.primary_theme_no || (perTheme.get(c.primary_theme_no) ?? 0) < PICKS_PER_THEME;
  const take = (c: T, slot: "MAIN" | "LAGGARD") => {
    picked.push({ ...c, slot });
    if (c.primary_theme_no) perTheme.set(c.primary_theme_no, (perTheme.get(c.primary_theme_no) ?? 0) + 1);
  };
  const laggardSlots = maxPicks >= 5 ? 2 : 1;
  for (const c of eligible) {
    if (picked.length >= Math.min(laggardSlots, maxPicks)) break;
    if (isLaggard(c) && room(c)) take(c, "LAGGARD");
  }
  for (const c of eligible) {
    if (picked.length >= maxPicks) break;
    if (picked.some((p) => p.stock_code === c.stock_code) || !room(c)) continue;
    take(c, "MAIN");
  }
  return picked.sort((a, b) => b.score - a.score);
}

// ─────────────────────────────────────────────────────────────
// 사실 문장·코드 기본 주의 문장 (AI 입력이자 AI 실패 시 화면 문장)
// ─────────────────────────────────────────────────────────────

export interface FactInput {
  quote: UniverseQuote;
  chart: ChartFacts;
  theme: { theme_name: string; stage: ThemeStage; streak_days: number } | null;
  annual: { base_year: number; growth_pct: number | null; loss: boolean } | null;
  quarter_yoy: number | null;
  score: number;
}

const sign = (v: number) => `${v > 0 ? "+" : ""}${v}`;

export function buildPickFacts(x: FactInput): string[] {
  const c = x.chart;
  const turnover = round2((x.quote.trading_value / x.quote.market_cap) * 100);
  const facts = [
    `종가 ${Math.round(c.close).toLocaleString("ko-KR")}원, 등락률 ${sign(c.change_pct)}%`,
    `거래대금 ${formatKrwShort(x.quote.trading_value)}원, 시가총액 ${formatKrwShort(x.quote.market_cap)}원 (회전율 ${turnover}%)`,
    c.vol_ratio !== null ? `거래량은 최근 20일 평균의 ${c.vol_ratio}배` : "거래량 평균 비교 자료 없음",
    `20일선 대비 ${sign(c.disparity_pct)}%, 5거래일 누적 ${sign(c.cum5_pct)}%`,
    `윗꼬리는 하루 변동폭의 ${Math.round(c.shadow_ratio * 100)}%`,
    `이동평균선 ${c.alignment === "BULL" ? "정배열(5>20>60일)" : c.alignment === "BEAR" ? "역배열" : "혼조"}`,
  ];
  if (x.annual) {
    facts.push(
      x.annual.loss
        ? `${x.annual.base_year}년 영업이익 적자`
        : x.annual.growth_pct !== null
          ? `${x.annual.base_year}년 영업이익 전년 대비 ${sign(x.annual.growth_pct)}%`
          : `${x.annual.base_year}년 영업이익 흑자 전환 또는 비교 불가`,
    );
  }
  if (x.quarter_yoy !== null) facts.push(`최근 분기 영업이익 전년 같은 분기 대비 ${sign(x.quarter_yoy)}%`);
  if (x.theme) {
    facts.push(
      `대표 테마 '${x.theme.theme_name}' — ${THEME_STAGE_LABEL[x.theme.stage]}${x.theme.streak_days > 0 ? `, 상위권 ${x.theme.streak_days}일째` : ""}`,
    );
  }
  facts.push(`감별 점수 ${x.score}점 (100점 만점)`);
  return facts;
}

/** AI 주의 문장이 없을 때 쓰는 코드 문장 (최대 3줄, 항상 1줄 이상) */
export function codeCautions(x: FactInput, light: MarketLight): string[] {
  const c = x.chart;
  const out: string[] = [];
  if (c.vol_ratio !== null && c.vol_ratio >= 6) out.push(`거래량이 평소의 ${c.vol_ratio}배로 많아 단기 과열일 수 있어요.`);
  if (c.change_pct >= 12) out.push(`하루에 ${c.change_pct}% 올라 다음 날 되돌림이 나올 수 있어요.`);
  if (c.cum5_pct >= 20) out.push(`5거래일 동안 ${c.cum5_pct}% 올라 추격 매수는 조심하세요.`);
  if (c.disparity_pct >= 10) out.push(`20일선보다 ${c.disparity_pct}% 위에 있어 쉬어 갈 수 있어요.`);
  if (c.shadow_ratio >= 0.35) out.push("윗꼬리가 길어 높은 가격에서 판 물량이 있었어요.");
  if (x.theme && (x.theme.stage === "FATIGUE" || x.theme.stage === "EXIT")) {
    out.push(`대표 테마(${x.theme.theme_name})의 흐름이 ${THEME_STAGE_LABEL[x.theme.stage]} 단계예요.`);
  }
  if (x.quarter_yoy === null) out.push("최근 분기 실적을 전년과 비교할 자료가 없어요.");
  if (light !== "GREEN") out.push(`시장 신호등이 ${MARKET_LIGHT_LABEL[light].split(" · ")[0]}이라 비중을 줄여 보세요.`);
  if (!out.length) out.push("뚜렷한 위험 신호는 없지만, 들어가기 전에 손절 기준을 먼저 정해 두세요.");
  return out.slice(0, 3);
}
