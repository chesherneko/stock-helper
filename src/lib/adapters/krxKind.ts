/**
 * 한국거래소 KIND 상장법인목록 다운로드 (시드 스크립트 전용).
 * 응답은 엑셀 확장자를 단 HTML 표이고, 보통 EUC-KR 로 옵니다.
 * 시장마다 요청 1번 → 코스피·코스닥 합쳐 2번이면 현재 상장 종목과 시장 구분을 모두 얻습니다.
 */
import { decodeEntities } from "../text/html";
import { STOCK_CODE_RE } from "../stockCode";
import type { Sector } from "../../types/stock";

export type KindMarket = "KOSPI" | "KOSDAQ";

export interface KindListing {
  stock_code: string; // 6자리 (앞자리 0 채움, 영문 대문자 허용)
  stock_name: string;
  market: KindMarket;
  /** KIND '업종' (한국표준산업분류 중분류, 예: "반도체 제조업"). 열이 없으면 "" */
  industry: string;
  /** KIND '주요제품' (자유 기재, 예: "반도체 검사장비"). 열이 없으면 "" */
  products: string;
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

/** KIND HTML 표 → 종목 목록. 머리글(회사명·종목코드·업종·주요제품)로 열 위치를 찾고, 종목코드는 6자리로 0 채움 */
export function parseKindTable(html: string, market: KindMarket): KindListing[] {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => cellText(c[1])),
  );
  const headerIdx = rows.findIndex((r) => r.includes("회사명") && r.includes("종목코드"));
  if (headerIdx < 0) throw new Error(`KIND ${market} 목록 형식이 바뀌었어요 (회사명·종목코드 머리글 없음).`);
  const header = rows[headerIdx];
  const nameCol = header.indexOf("회사명");
  const codeCol = header.indexOf("종목코드");
  const industryCol = header.indexOf("업종");
  const productsCol = header.indexOf("주요제품");

  const out: KindListing[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    const rawCode = (r[codeCol] ?? "").replace(/\s+/g, "").toUpperCase();
    const name = r[nameCol] ?? "";
    if (!rawCode || !name || !/^[0-9A-Z]{1,6}$/.test(rawCode)) continue;
    const code = rawCode.padStart(6, "0");
    if (!STOCK_CODE_RE.test(code)) continue;
    out.push({
      stock_code: code,
      stock_name: name,
      market,
      industry: industryCol >= 0 ? (r[industryCol] ?? "") : "",
      products: productsCol >= 0 ? (r[productsCol] ?? "") : "",
    });
  }
  return out;
}

async function fetchKindOnce(market: KindMarket, timeoutMs: number): Promise<KindListing[]> {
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

/**
 * KIND 는 가끔(체감 4번에 1번꼴) 표 대신 1~2KB 짜리 안내 HTML 을 200 으로 돌려줍니다.
 * 그래서 형식 오류·빈 목록·일시 오류면 잠깐 쉬었다가 최대 4번까지 다시 받습니다.
 */
export async function fetchKindListings(market: KindMarket, timeoutMs = 15_000, attempts = 4): Promise<KindListing[]> {
  let lastErr: unknown = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fetchKindOnce(market, timeoutMs);
    } catch (err) {
      lastErr = err;
      if (i < attempts) await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`KIND ${market} 목록 다운로드 실패`);
}

// ─────────────────────────────────────────────────────────────
// [Phase 5] KIND 업종·주요제품 → 앱 섹터 (순수 함수)
// ─────────────────────────────────────────────────────────────

type Rule = readonly [Exclude<Sector, "기타">, RegExp];

/**
 * 1순위: 주요제품 키워드. 업종(산업분류)은 너무 넓어서
 * 예) "특수 목적용 기계 제조업" 안에 반도체 장비·2차전지 장비·건설기계가 섞여 있음 → 제품으로 먼저 가름.
 * 위에서부터 처음 맞는 규칙을 씁니다 (순서가 곧 우선순위).
 */
const PRODUCT_RULES: readonly Rule[] = [
  ["반도체", /반도체|웨이퍼|HBM|D램|DRAM|낸드|NAND|파운드리|프로브\s*카드|테스트\s*소켓|포토마스크|노광|식각|증착|후공정|OSAT/i],
  ["2차전지", /[2이]차\s*전지|배터리|양극재|음극재|전해액|전해질|분리막|동박|리튬|전구체/],
  ["전력·로봇", /변압기|전력기기|차단기|배전반|전선|케이블|전력|송배전|초고압|발전기|터빈|터어빈|원자력|원전|로봇|감속기/],
  ["방산·조선", /방산|방위|유도무기|탄약|총포|자주포|전차|장갑차|레이더|선박|조선업|조선기자재|LNG선|함정|해양플랜트|항공기|우주|위성/],
  ["바이오", /의약품|신약|바이오|제약|항체|백신|진단|의료기기|임플란트|치료제|CDMO|세포|유전자|헬스케어/],
  ["자동차", /자동차|승용차|타이어|완성차|전장부품/],
  ["엔터·플랫폼", /게임|엔터|음반|음원|드라마|콘텐츠|방송|영화|웹툰|포털|플랫폼|광고|매니지먼트|공연/],
  ["IT·통신", /소프트웨어|통신|네트워크|5G|클라우드|정보보안|보안솔루션|IT서비스|디스플레이|OLED|LCD|PCB|인쇄회로|카메라\s*모듈|전자부품/],
  ["철강·화학·소재", /철강|강판|강관|화학|석유|정유|플라스틱|소재|비철|알루미늄|구리|아연|시멘트|유리|섬유|제지|고무/],
  ["건설·기계", /건설|토목|건축|플랜트|굴착기|중장비|엔지니어링|공작기계/],
  ["유통·소비재", /식품|음료|화장품|의류|패션|유통|백화점|편의점|면세|주류|라면|가구|생활용품|가정용|정수기|렌탈|여행|호텔/],
];

/** 2순위: KIND 업종(한국표준산업분류 중분류) */
const INDUSTRY_RULES: readonly Rule[] = [
  ["반도체", /반도체/],
  ["2차전지", /이차전지/],
  ["바이오", /의약|의료|생물|자연과학 및 공학 연구개발/],
  ["방산·조선", /선박|항공기|우주선|무기|총포탄/],
  ["전력·로봇", /전동기|발전기|전기 변환|절연선|케이블|전기장비|전구 및 조명|^전기업$|전기 및 통신 공사/],
  ["자동차", /자동차/],
  ["금융·지주", /금융|은행|저축기관|보험|신탁|집합투자|회사 본부|증권/],
  ["엔터·플랫폼", /영화|방송|오디오물|출판|자료처리|포털|인터넷|창작 및 예술|광고|유원지|오락|스포츠 서비스/],
  ["IT·통신", /소프트웨어|컴퓨터|통신|전자부품|영상 및 음향기기|정보 서비스|마그네틱|광학기기|정밀기기/],
  ["유통·소비재", /도매|소매|중개업|식품|식료품|음료|담배|의복|신발|가죽|가방|가구|가정용 기기|생활용품|숙박|여행|교습|교육|사료|도축|수산물|과실|곡물|유지|떡|악기|운동 및 경기용구|귀금속|직물|편조/],
  ["철강·화학·소재", /철강|금속|화학|석유|플라스틱|고무|유리|시멘트|요업|비금속|섬유|펄프|종이|판지|비료|목재|나무|합성/],
  ["건설·기계", /건설|건축|토목|공사업|기계|엔지니어링|기반조성/],
];

/**
 * KIND '업종'(+ 선택: '주요제품') → 앱 섹터 13개 중 하나. 아무것도 맞지 않으면 '기타'.
 * 지주회사는 업종이 "회사 본부"·"기타 금융업"으로 나오므로 제품보다 업종을 먼저 봅니다.
 */
export function mapKindIndustryToSector(industry: string, products = ""): Sector {
  const ind = (industry ?? "").trim();
  const prod = (products ?? "").trim();
  if (/회사 본부/.test(ind) || /지주회사|지주사업/.test(prod)) return "금융·지주";
  for (const [sector, re] of PRODUCT_RULES) if (prod && re.test(prod)) return sector;
  for (const [sector, re] of INDUSTRY_RULES) if (ind && re.test(ind)) return sector;
  return "기타";
}
