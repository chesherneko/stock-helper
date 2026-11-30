/**
 * [공시·테마 레이더] DART 공시 판정 규칙 — 100% 코드 (SPEC_RADAR 3.1, 3.2).
 * 금액 환산·배정방식·자사주 규모·빅테크/빅파마 매칭은 모두 여기서 계산하고, AI 는 이 결과를 풀어 쓰기만 합니다.
 * 네트워크를 쓰지 않는 순수 함수만 둡니다 (서버·배치·테스트 공용).
 */
import { unzipSync } from "fflate";
import { decodeEntities } from "@/lib/text/html";
import type { RadarExtractedMeta, RadarImpact, RadarTag } from "@/types/radar";

// ─────────────────────────────────────────────────────────────
// 1차: list.json 제목으로 본문 확인 후보 고르기
// ─────────────────────────────────────────────────────────────

/** Open DART list.json 한 행 (필요한 값만) */
export interface DartListRow {
  rcept_no: string;
  corp_code: string;
  corp_name: string;
  stock_code: string;
  /** Y 코스피 · K 코스닥 · N 코넥스 · E 기타 */
  corp_cls: string;
  report_nm: string;
  /** YYYYMMDD */
  rcept_dt: string;
}

/** 본문을 내려받아 볼 제목 키워드 */
export const TITLE_KEYWORDS = [
  "단일판매",
  "공급계약",
  "유상증자",
  "자기주식",
  "소각",
  "기술이전",
  "라이선스",
  "투자판단관련주요경영사항",
  "기타경영사항(자율공시)",
  "특허권취득",
] as const;

/**
 * 후보에서 빼는 제목: 첨부만 고친 정정, 주총·임원 보고, 결과보고, 자사주 처분, 계약 해지, 증자 철회 등.
 * ([기재정정] 은 내용이 바뀐 정정이라 후보로 남깁니다.)
 */
const TITLE_EXCLUDE_RE =
  /(첨부정정|첨부추가|주주총회|임원|주요주주|결과보고|처분|해지|철회|취소|연장|변경|신고서|투자설명서|증권발행실적|일괄신고)/;

const compact = (s: string) => s.replace(/\s+/g, "");

export function isRadarCandidate(row: Pick<DartListRow, "corp_cls" | "stock_code" | "report_nm">): boolean {
  if (row.corp_cls !== "Y" && row.corp_cls !== "K") return false;
  if (!/^[0-9A-Z]{6}$/.test((row.stock_code ?? "").trim())) return false;
  const t = compact(row.report_nm ?? "");
  if (!TITLE_KEYWORDS.some((k) => t.includes(k))) return false;
  // "[기재정정]단일판매ㆍ공급계약체결" 처럼 머리말은 떼고 본 제목으로 제외 규칙 확인
  if (/^\[(첨부정정|첨부추가)/.test(t)) return false;
  const body = t.replace(/^\[[^\]]*\]/, "");
  return !TITLE_EXCLUDE_RE.test(body);
}

/** 제목 머리말 [기재정정] 등을 떼고 공백 정리 */
export function cleanReportName(reportNm: string): string {
  return reportNm.replace(/^\s*(\[[^\]]*\]\s*)+/, "").replace(/\s+/g, " ").trim();
}

export function isCorrection(reportNm: string): boolean {
  return /^\s*\[(기재정정|정정)/.test(reportNm);
}

// ─────────────────────────────────────────────────────────────
// 본문(document.xml ZIP) → 표 줄 텍스트
// ─────────────────────────────────────────────────────────────

/**
 * DART XML → 줄 단위 텍스트. 표의 칸(TD/TE/TU/TH)은 " | " 로, 줄(TR·P)은 줄바꿈으로 남겨
 * "계약금액(원) | 1,234,000,000" 처럼 이름과 값을 같은 줄에서 찾을 수 있게 합니다.
 */
export function xmlToText(xml: string): string {
  const s = xml
    .replace(/<\?xml[^>]*\?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    // 거래소 공시(HTML 서식)의 스타일·스크립트는 글자가 아님
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    // 원문 XML·HTML 은 태그 사이에 줄바꿈이 들어 있어 표의 칸이 줄마다 흩어짐 → 먼저 공백 하나로 모은 뒤,
    // 표 줄(TR)·문단(P) 같은 구조 태그에서만 줄을 나눔 (예전에는 "계약금액" 과 금액이 다른 줄이 되어 못 읽었음)
    .replace(/\s+/g, " ")
    // 칸 안의 문단·줄바꿈은 칸을 쪼개지 않도록 공백으로
    .replace(/<(TD|TE|TU|TH)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (_m, tag: string, attrs: string, inner: string) =>
      `<${tag}${attrs}>${inner.replace(/<\/?(P|BR|DIV)\b[^>]*>/gi, " ")}</${tag}>`,
    )
    .replace(/<\/(TD|TE|TU|TH)\s*>/gi, " | ")
    .replace(/<(BR)\s*\/?>/gi, "\n")
    .replace(/<\/(TR|P|DIV|H\d|LI|TITLE|TABLE|TABLE-GROUP|SECTION-\d|LIBRARY|COVER-TITLE|PGBRK)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(s)
    .replace(/ /g, " ")
    .split("\n")
    .map((line) =>
      line
        .replace(/[ \t\r\f\v]+/g, " ")
        .split("|")
        .map((c) => c.trim())
        .filter((c) => c.length > 0)
        .join(" | "),
    )
    .filter((l) => l.length > 0)
    .join("\n");
}

function decodeXmlBytes(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const enc = head.match(/encoding=["']([\w-]+)["']/i)?.[1]?.toLowerCase();
  const label = enc && /euc-?kr|ks_c_5601|cp949/.test(enc) ? "euc-kr" : "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** 최대 글자 수 (아주 긴 첨부 서류가 섞여도 메모리·시간을 넘지 않게) */
const MAX_DOC_CHARS = 400_000;

/** document.xml ZIP → 본문 텍스트 (본문 XML 을 먼저, 첨부는 뒤에). 풀 수 없으면 "" */
export function extractDocumentText(zip: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch {
    return "";
  }
  // 파일 이름이 접수번호.xml 인 것이 본문, 접수번호_00760.xml 같은 것이 첨부
  const names = Object.keys(files)
    .filter((n) => /\.xml$/i.test(n))
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  let out = "";
  for (const n of names) {
    if (out.length >= MAX_DOC_CHARS) break;
    out += (out ? "\n" : "") + xmlToText(decodeXmlBytes(files[n]));
  }
  return out.slice(0, MAX_DOC_CHARS);
}

// ─────────────────────────────────────────────────────────────
// 표에서 값 찾기
// ─────────────────────────────────────────────────────────────

const UNIT_MULTIPLIER: Record<string, number> = { 원: 1, 천원: 1e3, 백만원: 1e6, 억원: 1e8 };
const UNIT_IN_PARENS_RE = /\(\s*(백만원|천원|억원|원)\s*\)/;
const UNIT_DECLARED_RE = /단위\s*[:：]?\s*(백만원|천원|억원|원)/;
const FOREIGN_UNIT_RE = /(USD|US\$|달러|EUR|유로|JPY|엔화|CNY|위안)/i;

/** 셀의 첫 숫자 (콤마·소수·음수 허용). "-" 만 있으면 null */
export function parseNumberCell(cell: string): number | null {
  const m = cell.replace(/\s/g, "").match(/^\(?(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\)?%?/);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) ? v : null;
}

/** 이 줄(또는 바로 위 몇 줄)의 금액 단위 → 원 환산 배수. 외화 단위면 null */
export function detectUnitMultiplier(labelCell: string, line: string, above: string[]): number | null {
  const inLabel = labelCell.match(UNIT_IN_PARENS_RE)?.[1];
  if (inLabel) return UNIT_MULTIPLIER[inLabel];
  if (FOREIGN_UNIT_RE.test(labelCell)) return null;
  const inLine = line.match(UNIT_IN_PARENS_RE)?.[1] ?? line.match(UNIT_DECLARED_RE)?.[1];
  if (inLine) return UNIT_MULTIPLIER[inLine];
  if (FOREIGN_UNIT_RE.test(line)) return null;
  for (const a of [...above].reverse()) {
    const d = a.match(UNIT_DECLARED_RE)?.[1];
    if (d) return UNIT_MULTIPLIER[d];
  }
  return 1;
}

interface LabeledCell {
  /** 이름 칸 뒤의 칸들 */
  rest: string[];
  label: string;
  line: string;
  index: number;
}

/** 이름 칸(공백 무시)이 labelRe 에 맞는 줄들 */
function findLabeled(lines: string[], labelRe: RegExp): LabeledCell[] {
  const out: LabeledCell[] = [];
  lines.forEach((line, index) => {
    const cells = line.split(" | ");
    const i = cells.findIndex((c) => labelRe.test(compact(c)));
    if (i >= 0) out.push({ rest: cells.slice(i + 1), label: cells[i], line, index });
  });
  return out;
}

/**
 * 정정 공시는 맨 위에 "정정 전 | 정정 후" 표가 먼저 나와서, 그대로 읽으면 정정 전 값이 잡힘.
 * 본문 표의 줄(이름 칸 뒤에 값 칸이 하나뿐)이 있으면 그 줄만 씀.
 */
function preferMainRows(hits: LabeledCell[]): LabeledCell[] {
  const main = hits.filter((h) => h.rest.filter((c) => c.trim() !== "").length === 1);
  return main.length ? main : hits;
}

/** 이름 칸 뒤 첫 숫자 칸을 원으로 환산한 값들 (외화 단위 줄은 건너뜀) */
export function findMoneyValues(lines: string[], labelRe: RegExp, opts: { correction?: boolean } = {}): number[] {
  const out: number[] = [];
  const hits = findLabeled(lines, labelRe);
  for (const hit of opts.correction ? preferMainRows(hits) : hits) {
    const mult = detectUnitMultiplier(hit.label, hit.line, lines.slice(Math.max(0, hit.index - 4), hit.index));
    if (mult === null) continue;
    for (const c of hit.rest) {
      if (FOREIGN_UNIT_RE.test(c)) break;
      const v = parseNumberCell(c);
      if (v !== null) {
        if (v > 0) out.push(v * mult);
        break;
      }
    }
  }
  return out;
}

/** 이름 칸 뒤 첫 숫자 (비율·주식 수 등 단위 환산 없음) */
export function findNumber(lines: string[], labelRe: RegExp): number | null {
  for (const hit of findLabeled(lines, labelRe)) {
    for (const c of hit.rest) {
      const v = parseNumberCell(c);
      if (v !== null) return v;
    }
  }
  return null;
}

/** 매출액 대비(%) — 정정 공시면 본문 표(정정 후) 값을 쓰고, 말이 안 되게 큰 값(금액이 잘못 잡힘)은 버림 */
export function findSalesRatio(lines: string[], correction = false): number | null {
  const hits = findLabeled(lines, /매출액대비/);
  const ok = (v: number | null): v is number => v !== null && v >= 0 && v <= 100_000;
  for (const hit of preferMainRows(hits)) {
    const vals = hit.rest.map(parseNumberCell).filter(ok);
    if (vals.length) return correction ? vals[vals.length - 1] : vals[0];
  }
  return null;
}

/** 이름 칸 뒤 첫 글자 칸 (숫자·"-" 만 있는 칸은 건너뜀) */
export function findText(lines: string[], labelRe: RegExp): string | null {
  for (const hit of findLabeled(lines, labelRe)) {
    const v = hit.rest.find((c) => c !== "-" && parseNumberCell(c) === null && /[가-힣A-Za-z]/.test(c));
    if (v) return v.slice(0, 80);
  }
  return null;
}

// ─────────────────────────────────────────────────────────────
// 빅테크 · 글로벌 제약사 사전 (SPEC_RADAR 3.2-6)
// ─────────────────────────────────────────────────────────────

interface Entity {
  name: string;
  re: RegExp;
  /** 오탐이 잦은 약어: 계약상대·배정대상 칸에서만 인정 */
  counterpartyOnly?: boolean;
}

/** 한글 단어 경계 (앞뒤가 한글이 아님) */
const KB = "(?<![가-힣])";
const KA = "(?![가-힣])";

export const BIG_TECH: Entity[] = [
  { name: "삼성전자", re: /삼성전자(?!우)|Samsung\s*Electronics/i },
  { name: "삼성디스플레이", re: /삼성디스플레이|Samsung\s*Display/i },
  { name: "삼성SDI", re: /삼성\s*SDI|삼성에스디아이|Samsung\s*SDI/i },
  { name: "애플", re: /\bApple\b|애플(?!리케이|리캐이)/ },
  { name: "아마존", re: /\bAmazon\b|아마존|\bAWS\b/ },
];

export const GLOBAL_PHARMA: Entity[] = [
  { name: "화이자", re: /\bPfizer\b|화이자/i },
  { name: "로슈", re: /\bRoche\b|로슈/i },
  { name: "노바티스", re: /\bNovartis\b|노바티스/i },
  { name: "머크(MSD)", re: /\bMerck\b|머크|\bMSD\b/ },
  { name: "존슨앤드존슨", re: /Johnson\s*(&|and)\s*Johnson|존슨\s*앤\s*드?\s*존슨/i },
  { name: "얀센", re: /\bJanssen\b|얀센/i },
  { name: "아스트라제네카", re: /Astra\s*Zeneca|아스트라\s*제네카/i },
  { name: "사노피", re: /\bSanofi\b|사노피/i },
  { name: "GSK", re: /\bGSK\b|Glaxo\s*SmithKline|글락소스미스클라인/ },
  { name: "일라이릴리", re: new RegExp(`\\bEli\\s*Lilly\\b|\\bLilly\\b|일라이\\s*릴리|${KB}릴리${KA}`) },
  { name: "BMS", re: /Bristol[\s-]*Myers|브리스톨/i },
  { name: "BMS", re: /\bBMS\b/, counterpartyOnly: true },
  { name: "애브비", re: /\bAbbVie\b|애브비/i },
  { name: "암젠", re: /\bAmgen\b|암젠/i },
  { name: "길리어드", re: /\bGilead\b|길리어드/i },
  { name: "베링거인겔하임", re: /Boehringer|베링거\s*인겔하임/i },
  { name: "다케다", re: /\bTakeda\b|다케다/i },
  { name: "노보노디스크", re: /Novo\s*Nordisk|노보\s*노디스크/i },
  { name: "모더나", re: /\bModerna\b|모더나/i },
  { name: "리제네론", re: /\bRegeneron\b|리제네론/i },
  { name: "바이오젠", re: new RegExp(`\\bBiogen\\b|${KB}바이오젠${KA}`, "i") },
  { name: "바이엘", re: /\bBayer\b|바이엘/i },
];

const PARTNER_LINE_RE =
  /(계약상대|상대방|거래상대|배정대상|대상자|주요내용|세부내용|계약내용|계약명|계약의주요|기술도입|기술이전|라이선스|공급계약내용|판매ㆍ공급계약내용|제목)/;
const COUNTERPARTY_LINE_RE = /(계약상대|상대방|거래상대|배정대상|대상자)/;

/** 공시 본문에서 빅테크·빅파마 이름 찾기 (자기 회사 이름은 제외) */
export function findPartners(lines: string[], ownName: string, allowFullText: boolean): string[] {
  const focus = findLabeled(lines, PARTNER_LINE_RE).map((h) => h.rest.join(" "));
  // 배정대상자 표처럼 이름이 다음 줄들에 있는 경우를 위해 아래 5줄까지 함께 봄
  const counterparty = findLabeled(lines, COUNTERPARTY_LINE_RE).map((h) =>
    [h.rest.join(" "), ...lines.slice(h.index + 1, h.index + 6)].join(" "),
  );
  const focusText = focus.length ? [...focus, ...counterparty].join("\n") : allowFullText ? lines.join("\n") : "";
  const cpText = counterparty.join("\n");
  const own = compact(ownName).toLowerCase();
  const found = new Set<string>();
  for (const e of [...BIG_TECH, ...GLOBAL_PHARMA]) {
    const text = e.counterpartyOnly ? cpText : focusText;
    if (!text || !e.re.test(text)) continue;
    // 자기 회사(예: 삼성전자가 낸 공시의 "삼성전자")는 상대방이 아님
    if (own && own.includes(compact(e.name).toLowerCase())) continue;
    found.add(e.name);
  }
  return [...found];
}

// ─────────────────────────────────────────────────────────────
// 2차: 본문 규칙 판정
// ─────────────────────────────────────────────────────────────

export const TRILLION_KRW = 1_000_000_000_000;
export const TEN_BILLION_KRW = 10_000_000_000; // 100억
export const FIVE_BILLION_KRW = 5_000_000_000; // 50억

const CONTRACT_AMOUNT_RE = /(계약금액|수주금액|계약총액)/;
const BUYBACK_AMOUNT_RE = /(취득예정금액|계약금액|소각예정금액|소각할주식의가액|소각가액|소각금액)/;
const CAPITAL_USE_RE = /^(-|\d+\.|[가-하]\.)?(시설자금|영업양수자금|운영자금|채무상환자금|타법인증권취득자금|기타자금)/;
const BIO_RE = /(기술이전|기술수출|라이선스아웃|라이센스아웃|licenseout|license-out|마일스톤|milestone|임상시험계획승인)/i;
/** 단순 임상 종료·지연·중단 공시는 바이오 호재가 아님 */
const BIO_NEGATIVE_TITLE_RE = /(중단|지연|종료|취하|실패|반환|해지|철회)/;

export interface JudgeInput {
  report_nm: string;
  stock_name: string;
  /** xmlToText / extractDocumentText 결과 */
  text: string;
  /** 본문에 발행주식총수가 없을 때 쓸 값 (자사주 비율 계산용, 정기보고서 기준) */
  totalShares?: number | null;
}

export interface JudgeResult {
  tags: RadarTag[];
  meta: RadarExtractedMeta;
  /** 자사주 공시의 취득·소각 예정 주식 수 (발행주식총수를 따로 찾아 다시 판정할 때 씀) */
  buybackShares: number | null;
}

function maxOrNull(values: number[]): number | null {
  return values.length ? Math.max(...values) : null;
}

export function judgeDisclosure({ report_nm, stock_name, text, totalShares = null }: JudgeInput): JudgeResult {
  const title = compact(cleanReportName(report_nm));
  const lines = text.split("\n");
  const flat = compact(text);

  const isContract = /(단일판매|공급계약|수주)/.test(title);
  const isSupply = /단일판매/.test(title) && /공급계약/.test(title);
  const isRights = /유상증자/.test(title);
  const buybackType: RadarExtractedMeta["buybackType"] = /소각/.test(title)
    ? "CANCEL"
    : /자기주식/.test(title) && /신탁/.test(title)
      ? "TRUST"
      : /자기주식취득/.test(title)
        ? "ACQUIRE"
        : null;
  const isCapitalAction = isRights || buybackType !== null;

  const meta: RadarExtractedMeta = {
    amountKrw: null,
    salesRatioPct: null,
    counterparty: null,
    allotmentType: null,
    buybackType,
    sharesRatioPct: null,
    partners: [],
    correction: isCorrection(report_nm),
  };
  const tags = new Set<RadarTag>();
  let buybackShares: number | null = null;

  // 1·2) 계약
  if (isContract) {
    meta.amountKrw = maxOrNull(findMoneyValues(lines, CONTRACT_AMOUNT_RE, { correction: meta.correction }));
    meta.salesRatioPct = findSalesRatio(lines, meta.correction);
    meta.counterparty = findText(lines, /^(\d+\.)?(계약상대방?|거래상대방?)/);
    if (meta.amountKrw !== null && meta.amountKrw >= TRILLION_KRW) tags.add("TRILLION_CONTRACT");
    if (
      isSupply &&
      ((meta.salesRatioPct !== null && meta.salesRatioPct >= 10) ||
        (meta.amountKrw !== null && meta.amountKrw >= TEN_BILLION_KRW))
    ) {
      tags.add("SUPPLY_CONTRACT");
    }
  }

  // 3) 제3자배정 유상증자
  if (isRights) {
    meta.allotmentType = findText(lines, /증자방식/);
    const thirdParty = meta.allotmentType
      ? /제3자배정/.test(compact(meta.allotmentType))
      : flat.includes("제3자배정증자");
    if (thirdParty) tags.add("THIRD_PARTY_CAP");
    const uses = findMoneyValues(lines, CAPITAL_USE_RE);
    meta.amountKrw = uses.length ? uses.reduce((a, b) => a + b, 0) : null;
  }

  // 4) 자사주 취득·신탁·소각
  if (buybackType) {
    meta.amountKrw = maxOrNull(findMoneyValues(lines, BUYBACK_AMOUNT_RE, { correction: meta.correction }));
    const shares =
      buybackType === "CANCEL"
        ? findNumber(lines, /소각할주식의(종류와)?수|소각할주식수|소각주식수/)
        : findNumber(lines, /취득예정주식/);
    buybackShares = shares;
    const total = findNumber(lines, /발행주식총수/) ?? totalShares;
    if (shares !== null && total !== null && total > 0 && shares > 0 && shares <= total) {
      meta.sharesRatioPct = Math.round((shares / total) * 10000) / 100;
    }
    const amt = meta.amountKrw ?? 0;
    if (
      amt >= TEN_BILLION_KRW ||
      (meta.sharesRatioPct !== null && meta.sharesRatioPct >= 1.5) ||
      (buybackType === "CANCEL" && amt >= FIVE_BILLION_KRW)
    ) {
      tags.add("BIG_BUYBACK");
    }
  }

  // 5) 바이오 기술이전 (증자·자사주 공시의 자금 용도 문구는 제외)
  if (!isCapitalAction && BIO_RE.test(flat) && !BIO_NEGATIVE_TITLE_RE.test(title)) tags.add("BIO_TECH");

  // 6) 빅테크·빅파마: 계약상대·주요내용 칸 (자율공시·투자판단은 표가 없으면 본문 전체)
  const allowFull = /(투자판단|자율공시|기술이전|라이선스|특허)/.test(title);
  meta.partners = findPartners(lines, stock_name, allowFull);
  if (meta.partners.length) tags.add("BIG_TECH_PHARMA");

  return { tags: [...tags], meta, buybackShares };
}

// ─────────────────────────────────────────────────────────────
// 화면용 문장 (코드 기본값)
// ─────────────────────────────────────────────────────────────

/** 1.23e12 → "1.2조원", 3.4e10 → "340억원", 5e7 → "5,000만원" */
export function formatKrwCompact(krw: number): string {
  if (krw >= TRILLION_KRW) return `${(Math.round(krw / 1e11) / 10).toString()}조원`;
  if (krw >= 1e8) return `${Math.round(krw / 1e8).toLocaleString("ko-KR")}억원`;
  return `${Math.round(krw / 1e4).toLocaleString("ko-KR")}만원`;
}

const pct = (v: number) => `${Math.round(v * 10) / 10}%`;

export function buildHeadline(reportNm: string, meta: RadarExtractedMeta): string {
  const base = cleanReportName(reportNm);
  const parts: string[] = [];
  if (meta.allotmentType) parts.push(meta.allotmentType.replace(/\s+/g, ""));
  if (meta.amountKrw !== null) parts.push(meta.allotmentType ? `조달 ${formatKrwCompact(meta.amountKrw)}` : formatKrwCompact(meta.amountKrw));
  if (meta.salesRatioPct !== null) parts.push(`매출 대비 ${pct(meta.salesRatioPct)}`);
  if (meta.sharesRatioPct !== null) parts.push(`발행주식의 ${pct(meta.sharesRatioPct)}`);
  return parts.length ? `${base} (${parts.join(" · ")})` : base;
}

export function buildChips(meta: RadarExtractedMeta): { label: string; value: string }[] {
  const chips: { label: string; value: string }[] = [];
  const amountLabel = meta.buybackType === "CANCEL" ? "소각 금액" : meta.buybackType ? "취득 금액" : meta.allotmentType ? "조달 금액" : "계약 금액";
  if (meta.amountKrw !== null) chips.push({ label: amountLabel, value: formatKrwCompact(meta.amountKrw) });
  if (meta.salesRatioPct !== null) chips.push({ label: "매출 대비", value: pct(meta.salesRatioPct) });
  if (meta.sharesRatioPct !== null) chips.push({ label: "발행주식 대비", value: pct(meta.sharesRatioPct) });
  if (meta.allotmentType) chips.push({ label: "배정방식", value: meta.allotmentType });
  if (meta.counterparty) chips.push({ label: meta.allotmentType ? "배정 대상" : "상대방", value: meta.counterparty });
  if (meta.partners.length) chips.push({ label: "글로벌 파트너", value: meta.partners.join(", ") });
  if (meta.correction) chips.push({ label: "구분", value: "정정 공시" });
  return chips;
}

/** AI 가 실패했을 때 쓰는 1줄 쉬운 해설 (수치는 meta 값만) */
export function codeSummary(tags: RadarTag[], meta: RadarExtractedMeta): string {
  const amt = meta.amountKrw !== null ? formatKrwCompact(meta.amountKrw) : null;
  const ratio = meta.salesRatioPct !== null ? ` (최근 1년 매출의 ${pct(meta.salesRatioPct)})` : "";
  const has = (t: RadarTag) => tags.includes(t);
  if (has("TRILLION_CONTRACT")) return `${amt} 규모의 아주 큰 계약을 맺었다고 알렸어요${ratio}.`;
  if (has("SUPPLY_CONTRACT")) return `${amt ? `${amt} 규모 ` : ""}물건을 공급하는 계약을 맺었어요${ratio}.`;
  if (has("BIG_BUYBACK")) {
    const what = amt ? `${amt}어치 ` : "";
    if (meta.buybackType === "CANCEL") return `회사가 ${what}자기 주식을 없애(소각) 전체 주식 수를 줄이기로 했어요.`;
    if (meta.buybackType === "TRUST") return `증권사 신탁 계약으로 ${what}자기 주식을 사들이기로 했어요.`;
    return `회사가 ${what}자기 주식을 사들이기로 했어요.`;
  }
  if (has("THIRD_PARTY_CAP")) {
    return `특정 투자자에게 새 주식을 팔아 ${amt ? `${amt}을 ` : "돈을 "}모아요. 주식 수가 늘어 기존 주주 몫이 줄 수 있어요.`;
  }
  if (has("BIO_TECH")) return "기술이전·임상 승인 같은 바이오 관련 중요한 소식을 알렸어요.";
  if (has("BIG_TECH_PHARMA")) return `${meta.partners.join(", ")} 관련 내용이 들어 있는 공시예요.`;
  return "회사가 중요한 경영 사항을 알렸어요.";
}

/** 코드 기본 단기 영향: 제3자 유증만 있으면 중립(희석 가능성), 나머지는 호재 */
export function defaultImpact(tags: RadarTag[]): RadarImpact {
  if (tags.length === 1 && tags[0] === "THIRD_PARTY_CAP") return "NEUTRAL";
  return tags.length ? "POSITIVE" : "NEUTRAL";
}

/** AI 해설용 사실 문장 (숫자 검증 근거) */
export function radarFacts(reportNm: string, tags: RadarTag[], meta: RadarExtractedMeta): string[] {
  return [buildHeadline(reportNm, meta), ...buildChips(meta).map((c) => `${c.label}: ${c.value}`), `판정: ${tags.join(", ")}`];
}
