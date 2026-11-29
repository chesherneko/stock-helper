/**
 * Open DART 공통 호출부 (서버 API Route 와 scripts/ 에서 함께 사용 — server-only 아님).
 * 문서: https://opendart.fss.or.kr/guide/main.do
 */
import { unzipSync } from "fflate";
import { UpstreamError, fetchWithTimeout } from "./upstream";
import { STOCK_CODE_RE, normalizeStockCode } from "../stockCode";

export const DART_BASE = "https://opendart.fss.or.kr/api";

/** 공시 원문 뷰어 URL */
export function dartViewerUrl(rceptNo: string): string {
  return `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${encodeURIComponent(rceptNo)}`;
}

/** Open DART 응답 상태 코드 → 사용자 안내 */
const STATUS_MESSAGE: Record<string, string> = {
  "010": "Open DART 인증키가 등록되지 않았어요. OPENDART_API_KEY 값을 확인해 주세요.",
  "011": "Open DART 인증키를 사용할 수 없는 상태예요. OPENDART_API_KEY 값을 확인해 주세요.",
  "012": "접근이 허용되지 않은 IP라 Open DART를 쓸 수 없어요.",
  "020": "오늘 Open DART 조회 한도(약 2만 건)를 넘었어요. 내일 다시 시도해 주세요.",
  "021": "Open DART에 한 번에 조회할 수 있는 회사 수를 넘었어요.",
  "100": "Open DART 요청 값이 올바르지 않아요.",
  "101": "Open DART 요청 값이 올바르지 않아요.",
  "800": "Open DART가 점검 중이에요. 잠시 후 다시 시도해 주세요.",
  "900": "Open DART에서 알 수 없는 오류가 났어요. 잠시 후 다시 시도해 주세요.",
  "901": "Open DART 인증키 사용 기간이 끝났어요. 키를 다시 발급받아 주세요.",
};

/** 상태 코드 "013" = 조회된 데이터 없음 → 오류가 아니라 빈 결과 */
export const DART_NO_DATA = "013";

export interface DartJson {
  status: string;
  message?: string;
  list?: unknown[];
  [key: string]: unknown;
}

export function requireDartKey(key: string | null | undefined): string {
  if (!key) {
    throw new UpstreamError(
      "dart",
      "missing_key",
      "Open DART 키(OPENDART_API_KEY)가 설정되지 않아 공시·재무 정보를 불러올 수 없어요.",
    );
  }
  return key;
}

/**
 * JSON API 호출. status "000" 또는 "013"(데이터 없음)은 정상으로 돌려주고,
 * 나머지 상태 코드는 한국어 안내가 담긴 UpstreamError 로 던집니다.
 */
export async function dartGetJson(
  apiKey: string,
  path: string,
  params: Record<string, string>,
): Promise<DartJson> {
  const qs = new URLSearchParams({ crtfc_key: apiKey, ...params });
  const res = await fetchWithTimeout("dart", `${DART_BASE}/${path}?${qs.toString()}`);
  if (!res.ok) {
    throw new UpstreamError("dart", "error", `Open DART 서버 응답 오류(${res.status})예요. 잠시 후 다시 시도해 주세요.`);
  }
  let json: DartJson;
  try {
    json = (await res.json()) as DartJson;
  } catch {
    throw new UpstreamError("dart", "error", "Open DART 응답을 읽지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  const status = String(json.status ?? "");
  if (status === "000" || status === DART_NO_DATA) return { ...json, status };
  const kind = status === "010" || status === "011" || status === "901" ? "missing_key" : "error";
  throw new UpstreamError(
    "dart",
    kind,
    STATUS_MESSAGE[status] ?? `Open DART 오류(${status}): ${json.message ?? "알 수 없는 오류"}`,
  );
}

// ─────────────────────────────────────────────────────────────
// corpCode.xml — 전체 회사 고유번호(8자리) ↔ 종목코드(6자리) 매핑
// ─────────────────────────────────────────────────────────────

export interface CorpCodeEntry {
  corp_code: string; // 8자리
  corp_name: string;
  stock_code: string; // 6자리 (상장사만)
  modify_date: string;
}

function decodeXmlText(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decodeXmlText(m[1]) : "";
}

/** CORPCODE.xml 본문에서 6자리 stock_code(숫자·영문 대문자) 가 있는 상장사만 추출 */
export function parseCorpCodeXml(xml: string): CorpCodeEntry[] {
  const out: CorpCodeEntry[] = [];
  const re = /<list>([\s\S]*?)<\/list>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const block = m[1];
    const stock_code = normalizeStockCode(tag(block, "stock_code"));
    if (!STOCK_CODE_RE.test(stock_code)) continue;
    const corp_code = tag(block, "corp_code");
    if (!/^\d{8}$/.test(corp_code)) continue;
    out.push({
      corp_code,
      corp_name: tag(block, "corp_name"),
      stock_code,
      modify_date: tag(block, "modify_date"),
    });
  }
  return out;
}

/** corpCode.xml ZIP 원본 그대로 다운로드 (시드 스크립트가 캐시로 저장할 수 있게) */
export async function downloadCorpCodeArchive(apiKey: string, timeoutMs = 60_000): Promise<Uint8Array> {
  const res = await fetchWithTimeout(
    "dart",
    `${DART_BASE}/corpCode.xml?crtfc_key=${encodeURIComponent(apiKey)}`,
    {},
    timeoutMs,
  );
  if (!res.ok) {
    throw new UpstreamError("dart", "error", `Open DART corpCode 다운로드 실패(${res.status})`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  // 정상 응답은 ZIP("PK" 시그니처). 키 오류 등은 XML/JSON 으로 status 가 옵니다.
  if (!(buf[0] === 0x50 && buf[1] === 0x4b)) {
    const text = new TextDecoder("utf-8").decode(buf);
    const status = text.match(/<status>(\d+)<\/status>/)?.[1] ?? text.match(/"status"\s*:\s*"(\d+)"/)?.[1] ?? "";
    const kind = status === "010" || status === "011" || status === "901" ? "missing_key" : "error";
    throw new UpstreamError(
      "dart",
      kind,
      STATUS_MESSAGE[status] ?? `Open DART corpCode 응답이 ZIP 파일이 아니에요 (status ${status || "?"}).`,
    );
  }
  return buf;
}

/** corpCode ZIP 또는 압축을 푼 CORPCODE.xml 바이트 → 상장사 목록 */
export function parseCorpCodeArchive(buf: Uint8Array): CorpCodeEntry[] {
  if (!(buf[0] === 0x50 && buf[1] === 0x4b)) {
    // ZIP 이 아니면 압축을 푼 XML 로 봄
    const xml = new TextDecoder("utf-8").decode(buf);
    if (!xml.includes("<list>")) throw new UpstreamError("dart", "error", "corpCode 파일이 ZIP 도 XML 도 아니에요.");
    return parseCorpCodeXml(xml);
  }
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(buf);
  } catch {
    throw new UpstreamError("dart", "error", "corpCode.xml 압축을 풀지 못했어요.");
  }
  const xmlName = Object.keys(files).find((n) => n.toLowerCase().endsWith(".xml"));
  if (!xmlName) throw new UpstreamError("dart", "error", "corpCode ZIP 안에 XML 파일이 없어요.");
  return parseCorpCodeXml(new TextDecoder("utf-8").decode(files[xmlName]));
}

/** corpCode.xml ZIP 다운로드 → 압축 해제 → 상장사 목록 */
export async function downloadListedCorpCodes(apiKey: string, timeoutMs = 60_000): Promise<CorpCodeEntry[]> {
  return parseCorpCodeArchive(await downloadCorpCodeArchive(apiKey, timeoutMs));
}
