import "server-only";
import type { AnalystReportItem, InvestorDay, RevenueMix } from "@/types";
import { STOCK_CODE_RE, normalizeStockCode } from "@/lib/stockCode";
import { MarketDataError, getText, parseHangeulKrw, parseNaverTrend, signedRatio, toIsoDate } from "./marketData";

/**
 * [종목 정보] 네이버 종목 통합 어댑터 — 종목 1개당 외부 요청 3회(병렬, 각 10초 타임아웃).
 *  1) m.stock.naver.com/api/stock/{code}/basic        현재가 · 전일 대비 · 등락률
 *  2) m.stock.naver.com/api/stock/{code}/integration  시총 · 거래대금 · PER/PBR · 52주 · 외국인 소진율 · 배당 ·
 *                                                     최근 5거래일 외국인/기관 · 동종업종 · 컨센서스 평균 · 최근 리포트 제목
 *  3) navercomp.wisereport.co.kr c1010001 (네이버 금융 '종목분석' 원본 HTML)
 *                                                     업종명(WICS) · 업종 PER · 발행주식수 · 투자의견 점수 · 추정기관수 · 증권사별 목표가
 *
 * 파서는 블록마다 따로 실패할 수 있게 나눠 두었습니다(형식이 바뀌면 그 블록만 null).
 */

const MOBILE_REFERER = "https://m.stock.naver.com/";

/** "5.64배" / "31,809원" / "45.84%" / "+2,554,942" → 숫자, "N/A"·"-"·빈 값 → null */
export function numOrNull(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[,\s]/g, "").replace(/(배|원|%|주)$/u, "").replace(/^\+/, "");
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

// ─────────────────────────────────────────────────────────────
// 1) basic
// ─────────────────────────────────────────────────────────────

export interface ParsedBasic {
  stockName: string | null;
  price: number;
  change: number;
  changeRate: number;
}

interface NaverDirection {
  code?: string;
  name?: string;
}

export function parseOverviewBasic(json: unknown): ParsedBasic | null {
  const s = json as {
    stockName?: string;
    closePrice?: string;
    compareToPreviousClosePrice?: string;
    compareToPreviousPrice?: NaverDirection;
    fluctuationsRatio?: string;
  } | null;
  if (!s || typeof s !== "object") return null;
  const price = numOrNull(s.closePrice);
  const change = signedRatio(s.compareToPreviousClosePrice, s.compareToPreviousPrice);
  const changeRate = signedRatio(s.fluctuationsRatio, s.compareToPreviousPrice);
  if (price === null || price <= 0 || !Number.isFinite(changeRate)) return null;
  return {
    stockName: typeof s.stockName === "string" ? s.stockName.trim() || null : null,
    price,
    change: Number.isFinite(change) ? change : 0,
    changeRate,
  };
}

// ─────────────────────────────────────────────────────────────
// 2) integration
// ─────────────────────────────────────────────────────────────

export interface ParsedKeyInfo {
  marketCapEok: number | null;
  tradingValueEok: number | null;
  per: number | null;
  pbr: number | null;
  eps: number | null;
  foreignRate: number | null;
  high52w: number | null;
  low52w: number | null;
  dividendYield: number | null;
  dps: number | null;
}

export interface ParsedPeer {
  stockCode: string;
  stockName: string;
  price: number | null;
  changeRate: number | null;
  marketCapEok: number | null;
}

export interface ParsedConsensusMean {
  score: number | null;
  targetAvg: number | null;
}

export interface ParsedIntegration {
  stockName: string | null;
  industryCode: string | null;
  keyInfo: ParsedKeyInfo | null;
  /** 최신이 앞 */
  investorDays: InvestorDay[];
  peers: ParsedPeer[] | null;
  consensus: ParsedConsensusMean | null;
  /** 최근 리포트 (목표가·의견 없음, wisereport 를 못 받을 때만 씀) */
  researches: AnalystReportItem[];
}

/** 억원 (digits 자리까지 반올림 — 거래대금이 1억 미만인 소형주를 위해 소수 1자리) */
function eokOf(raw: unknown, digits = 0): number | null {
  const won = parseHangeulKrw(raw);
  const f = 10 ** digits;
  if (Number.isFinite(won)) return Math.round((won / 1e8) * f) / f;
  const n = numOrNull(raw);
  return n === null ? null : n; // 단위 표기가 없으면 억원으로 봄
}

export function parseKeyInfo(totalInfos: unknown): ParsedKeyInfo | null {
  if (!Array.isArray(totalInfos)) return null;
  const by = new Map<string, unknown>();
  for (const t of totalInfos as { code?: string; value?: unknown }[]) if (t?.code) by.set(t.code, t.value);
  if (by.size === 0) return null;
  return {
    marketCapEok: eokOf(by.get("marketValue")),
    tradingValueEok: eokOf(by.get("accumulatedTradingValue"), 1),
    per: numOrNull(by.get("per")),
    pbr: numOrNull(by.get("pbr")),
    eps: numOrNull(by.get("eps")),
    foreignRate: numOrNull(by.get("foreignRate")),
    high52w: numOrNull(by.get("highPriceOf52Weeks")),
    low52w: numOrNull(by.get("lowPriceOf52Weeks")),
    dividendYield: numOrNull(by.get("dividendYieldRatio")),
    dps: numOrNull(by.get("dividend")),
  };
}

/** industryCompareInfo → 동종업종 종목 (시가총액 단위: 백만원 → 억원) */
export function parsePeers(list: unknown, selfCode: string): ParsedPeer[] | null {
  if (!Array.isArray(list)) return null;
  const out: ParsedPeer[] = [];
  for (const p of list as {
    itemCode?: string;
    stockName?: string;
    stockEndType?: string;
    closePrice?: string;
    fluctuationsRatio?: string;
    compareToPreviousPrice?: NaverDirection;
    marketValue?: string;
  }[]) {
    const code = normalizeStockCode(String(p?.itemCode ?? ""));
    const name = String(p?.stockName ?? "").trim();
    if (!STOCK_CODE_RE.test(code) || !name || code === selfCode) continue;
    if (p.stockEndType && p.stockEndType !== "stock") continue;
    const rate = signedRatio(p.fluctuationsRatio, p.compareToPreviousPrice);
    const capMillion = numOrNull(p.marketValue);
    out.push({
      stockCode: code,
      stockName: name,
      price: numOrNull(p.closePrice),
      changeRate: Number.isFinite(rate) ? rate : null,
      marketCapEok: capMillion === null ? null : Math.round(capMillion / 100),
    });
  }
  return out;
}

export function parseIntegration(json: unknown, selfCode: string): ParsedIntegration {
  const j = (json ?? {}) as Record<string, unknown>;
  const safe = <T>(fn: () => T, fallback: T): T => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };
  const consensusRaw = j.consensusInfo as { recommMean?: string; priceTargetMean?: string } | null | undefined;
  const consensus = consensusRaw
    ? { score: numOrNull(consensusRaw.recommMean), targetAvg: numOrNull(consensusRaw.priceTargetMean) }
    : null;
  const researches = safe(
    () =>
      ((Array.isArray(j.researches) ? j.researches : []) as { bnm?: string; wdt?: string }[])
        .filter((r) => r?.bnm)
        .map((r) => ({ broker: String(r.bnm).trim(), targetPrice: null, opinion: null, date: toIsoDate(r.wdt) }))
        .slice(0, 5),
    [] as AnalystReportItem[],
  );
  return {
    stockName: typeof j.stockName === "string" ? j.stockName : null,
    industryCode: typeof j.industryCode === "string" ? j.industryCode : null,
    keyInfo: safe(() => parseKeyInfo(j.totalInfos), null),
    investorDays: safe(() => parseNaverTrend(j.dealTrendInfos ?? []), [] as InvestorDay[]),
    peers: safe(() => parsePeers(j.industryCompareInfo, selfCode), null),
    consensus: consensus && (consensus.score !== null || consensus.targetAvg !== null) ? consensus : null,
    researches,
  };
}

// ─────────────────────────────────────────────────────────────
// 3) wisereport 기업 현황 HTML
// ─────────────────────────────────────────────────────────────

export interface ParsedWiseReport {
  industryName: string | null;
  industryPer: number | null;
  listedShares: number | null;
  high52w: number | null;
  low52w: number | null;
  consensus: { score: number | null; targetAvg: number | null; analystCount: number | null } | null;
  /** 증권사별 최신 목표가 (최신순) */
  reports: AnalystReportItem[];
}

function tableById(html: string, id: string): string | null {
  return html.match(new RegExp(`<table[^>]*id="${id}"[\\s\\S]*?</table>`, "i"))?.[0] ?? null;
}

function cellsOf(html: string): string[] {
  return [...html.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
}

/** 시세표(cTB11)에서 머리글이 label 로 시작하는 행의 값 */
function rowValue(table: string | null, label: string): string | null {
  if (!table) return null;
  for (const row of table.split(/<tr[\s>]/i)) {
    const th = row.match(/<th[^>]*>([\s\S]*?)<\/th>/i)?.[1];
    if (th && stripTags(th).replace(/\s/g, "").startsWith(label)) return cellsOf(row)[0] ?? null;
  }
  return null;
}

/** "26/11/24" → "2026-11-24" */
function wiseDate(raw: string): string {
  const m = raw.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  return m ? `20${m[1]}-${m[2]}-${m[3]}` : toIsoDate(raw);
}

export function parseWiseReport(html: string): ParsedWiseReport {
  const industryName = html.match(/WICS\s*:\s*([^<]+)</)?.[1]?.trim() || null;
  const industryPer = numOrNull(html.match(/업종PER\s*<b[^>]*>([^<]*)<\/b>/)?.[1]);

  const quote = tableById(html, "cTB11");
  const shares = rowValue(quote, "발행주식수")?.split("/")[0];
  const range = rowValue(quote, "52Weeks")?.split("/") ?? [];

  // 컨센서스 표: [포인터, 투자의견 점수, 목표주가, EPS, PER, 추정기관수]
  let consensus: ParsedWiseReport["consensus"] = null;
  const ct = tableById(html, "cTB15");
  if (ct) {
    const cells = cellsOf(ct);
    if (cells.length >= 6) {
      const score = numOrNull(cells[1]);
      const targetAvg = numOrNull(cells[2]);
      const analystCount = numOrNull(cells[5]);
      if (score !== null || targetAvg !== null) consensus = { score, targetAvg, analystCount };
    }
  }

  // 증권사별 목록: [제공처, 최종일자, 목표가, 직전목표가, 변동률, 투자의견, 직전투자의견]
  const reports: AnalystReportItem[] = [];
  const rt = tableById(html, "cTB24");
  if (rt) {
    for (const row of rt.split(/<tr[\s>]/i)) {
      const c = cellsOf(row);
      if (c.length < 6 || !/^\d{2}\/\d{2}\/\d{2}$/.test(c[1])) continue;
      reports.push({ broker: c[0], date: wiseDate(c[1]), targetPrice: numOrNull(c[2]), opinion: c[5] || null });
    }
    reports.sort((a, b) => b.date.localeCompare(a.date));
  }

  return {
    industryName,
    industryPer,
    listedShares: numOrNull(shares),
    high52w: numOrNull(range[0]),
    low52w: numOrNull(range[1]),
    consensus,
    reports,
  };
}

// ─────────────────────────────────────────────────────────────
// 4) wisereport 기업개요(c1020001) — 주요제품 매출구성 (반기마다 바뀜, 서비스가 하루 보관)
// ─────────────────────────────────────────────────────────────

/** 페이지 스크립트의 chartData1 = [["DS(반도체 등)",68.52],...] 와 제목의 "(2026 / 06)" 을 읽음. 없으면 null */
export function parseRevenueMix(html: string): RevenueMix | null {
  const raw = html.match(/var\s+chartData1\s*=\s*(\[[\s\S]*?\]);/)?.[1];
  if (!raw) return null;
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(rows)) return null;
  const items = rows
    .map((r) => (Array.isArray(r) ? { name: String(r[0] ?? "").trim(), pct: Number(r[1]) } : null))
    .filter((r): r is { name: string; pct: number } => !!r && !!r.name && Number.isFinite(r.pct) && r.pct > 0)
    .sort((a, b) => b.pct - a.pct);
  if (items.length === 0) return null;
  const m = html.match(/주요제품\s*매출구성\s*\((\d{4})\s*\/\s*(\d{1,2})\)/);
  return { asOf: m ? `${m[1]}년 ${Number(m[2])}월` : null, items };
}

export async function fetchRevenueMix(code: string): Promise<RevenueMix | null> {
  const html = await getText(
    "네이버 금융",
    `https://navercomp.wisereport.co.kr/v2/company/c1020001.aspx?cmp_cd=${encodeURIComponent(code)}`,
    { referer: "https://finance.naver.com/" },
  );
  return parseRevenueMix(html);
}

// ─────────────────────────────────────────────────────────────
// 조회 (3회 병렬)
// ─────────────────────────────────────────────────────────────

export type Settled<T> = { ok: true; value: T } | { ok: false; reason: string };

async function settle<T>(job: () => Promise<T>, fallbackReason: string): Promise<Settled<T>> {
  try {
    return { ok: true, value: await job() };
  } catch (err) {
    return { ok: false, reason: err instanceof MarketDataError ? err.message : fallbackReason };
  }
}

async function getJson(url: string, what: string): Promise<unknown> {
  const text = await getText("네이버 금융", url, { referer: MOBILE_REFERER });
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new MarketDataError(`네이버 금융 ${what}을(를) 읽지 못했어요.`, { cause: err });
  }
}

export interface NaverOverviewRaw {
  basic: Settled<ParsedBasic | null>;
  integration: Settled<ParsedIntegration>;
  wise: Settled<ParsedWiseReport>;
}

export async function fetchNaverOverview(code: string): Promise<NaverOverviewRaw> {
  const c = encodeURIComponent(code);
  const [basic, integration, wise] = await Promise.all([
    settle(
      async () => parseOverviewBasic(await getJson(`https://m.stock.naver.com/api/stock/${c}/basic`, "시세")),
      "네이버 금융 시세를 받지 못했어요.",
    ),
    settle(
      async () => parseIntegration(await getJson(`https://m.stock.naver.com/api/stock/${c}/integration`, "종목 정보"), code),
      "네이버 금융 종목 정보를 받지 못했어요.",
    ),
    settle(
      async () =>
        parseWiseReport(
          await getText("네이버 금융", `https://navercomp.wisereport.co.kr/v2/company/c1010001.aspx?cmp_cd=${c}`, {
            referer: "https://finance.naver.com/",
          }),
        ),
      "네이버 기업 분석 정보를 받지 못했어요.",
    ),
  ]);
  return { basic, integration, wise };
}
