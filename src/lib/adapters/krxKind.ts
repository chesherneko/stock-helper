/**
 * 한국거래소 KIND 상장법인목록 다운로드 (시드 스크립트 전용).
 * 응답은 엑셀 확장자를 단 HTML 표이고, 보통 EUC-KR 로 옵니다.
 * 시장마다 요청 1번 → 코스피·코스닥 합쳐 2번이면 현재 상장 종목과 시장 구분을 모두 얻습니다.
 */
import { decodeEntities } from "../text/html";

export type KindMarket = "KOSPI" | "KOSDAQ";

export interface KindListing {
  stock_code: string; // 6자리 (앞자리 0 채움)
  stock_name: string;
  market: KindMarket;
}

const KIND_URL = "https://kind.krx.co.kr/corpgeneral/corpList.do";
const MARKET_TYPE: Record<KindMarket, string> = { KOSPI: "stockMkt", KOSDAQ: "kosdaqMkt" };

/** Content-Type 이나 <meta charset> 에 UTF-8 이 명시돼 있지 않으면 EUC-KR 로 디코딩 */
export function decodeKindBody(buf: Uint8Array, contentType: string | null): string {
  const head = new TextDecoder("latin1").decode(buf.subarray(0, 2048));
  const declared = (contentType ?? "").match(/charset=([\w-]+)/i)?.[1] ?? head.match(/charset=["']?([\w-]+)/i)?.[1] ?? "";
  const charset = /utf-?8/i.test(declared) ? "utf-8" : "euc-kr";
  return new TextDecoder(charset).decode(buf);
}

const cellText = (html: string) =>
  decodeEntities(html.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();

/** KIND HTML 표 → 종목 목록. 머리글(회사명·종목코드)로 열 위치를 찾고, 종목코드는 6자리로 0 채움 */
export function parseKindTable(html: string, market: KindMarket): KindListing[] {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => cellText(c[1])),
  );
  const headerIdx = rows.findIndex((r) => r.includes("회사명") && r.includes("종목코드"));
  if (headerIdx < 0) throw new Error(`KIND ${market} 목록 형식이 바뀌었어요 (회사명·종목코드 머리글 없음).`);
  const header = rows[headerIdx];
  const nameCol = header.indexOf("회사명");
  const codeCol = header.indexOf("종목코드");

  const out: KindListing[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    const rawCode = (r[codeCol] ?? "").replace(/\s+/g, "").toUpperCase();
    const name = r[nameCol] ?? "";
    if (!rawCode || !name || !/^[0-9A-Z]{1,6}$/.test(rawCode)) continue;
    out.push({ stock_code: rawCode.padStart(6, "0"), stock_name: name, market });
  }
  return out;
}

export async function fetchKindListings(market: KindMarket, timeoutMs = 15_000): Promise<KindListing[]> {
  const url = `${KIND_URL}?method=download&searchType=13&marketType=${MARKET_TYPE[market]}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "User-Agent": "Mozilla/5.0 (stock-helper seed script)", Accept: "text/html,application/vnd.ms-excel,*/*" },
  });
  if (!res.ok) throw new Error(`KIND ${market} 목록 다운로드 실패 (HTTP ${res.status})`);
  const html = decodeKindBody(new Uint8Array(await res.arrayBuffer()), res.headers.get("content-type"));
  const list = parseKindTable(html, market);
  if (list.length < 100) throw new Error(`KIND ${market} 목록이 비정상적으로 적어요 (${list.length}개).`);
  return list;
}
