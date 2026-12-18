import { afterEach, describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import {
  buildChips,
  buildHeadline,
  codeSummary,
  defaultImpact,
  extractDocumentText,
  formatKrwCompact,
  isRadarCandidate,
  judgeDisclosure,
  xmlToText,
} from "@/lib/analysis/dartRadarRules";
import { buildOpSeries, defaultBaseYear, evaluateGrowth, needsEarlierYear, opProfitsByCorp } from "@/lib/analysis/highGrowth";
import { buildStockMatcher, clusterKeywordNews } from "@/lib/analysis/keywordNews";
import { DartCircuitOpenError, DartRateLimiter, dartLimitedJson, fetchSplittingOnError } from "@/lib/adapters/dartRateLimiter";
import { UpstreamError } from "@/lib/adapters/upstream";

/** DART XML 표 흉내: [["이름", "값", ...], ...] → <TABLE> */
function table(rows: string[][]): string {
  return `<TABLE>${rows.map((r) => `<TR>${r.map((c) => `<TD>${c}</TD>`).join("")}</TR>`).join("")}</TABLE>`;
}
function doc(...parts: string[]): string {
  return xmlToText(`<?xml version="1.0" encoding="utf-8"?><DOCUMENT><BODY>${parts.join("")}</BODY></DOCUMENT>`);
}

describe("1차 제목 후보 선별", () => {
  const row = (report_nm: string, corp_cls = "Y", stock_code = "005930") => ({ report_nm, corp_cls, stock_code });

  it("코스피·코스닥의 핵심 제목만 후보로 올린다", () => {
    expect(isRadarCandidate(row("단일판매ㆍ공급계약체결"))).toBe(true);
    expect(isRadarCandidate(row("[기재정정]단일판매ㆍ공급계약체결", "K"))).toBe(true);
    expect(isRadarCandidate(row("주요사항보고서(유상증자결정)"))).toBe(true);
    expect(isRadarCandidate(row("주요사항보고서(자기주식취득결정)"))).toBe(true);
    expect(isRadarCandidate(row("주식소각결정"))).toBe(true);
    expect(isRadarCandidate(row("투자판단관련주요경영사항(기술이전계약체결)"))).toBe(true);
  });

  it("코넥스·비상장, 첨부정정·결과보고·처분·해지는 뺀다", () => {
    expect(isRadarCandidate(row("단일판매ㆍ공급계약체결", "N"))).toBe(false);
    expect(isRadarCandidate(row("단일판매ㆍ공급계약체결", "Y", ""))).toBe(false);
    expect(isRadarCandidate(row("[첨부정정]단일판매ㆍ공급계약체결"))).toBe(false);
    expect(isRadarCandidate(row("자기주식취득결과보고서"))).toBe(false);
    expect(isRadarCandidate(row("주요사항보고서(자기주식처분결정)"))).toBe(false);
    expect(isRadarCandidate(row("단일판매ㆍ공급계약해지"))).toBe(false);
    expect(isRadarCandidate(row("임원ㆍ주요주주특정증권등소유상황보고서"))).toBe(false);
    expect(isRadarCandidate(row("분기보고서 (2026.09)"))).toBe(false);
  });
});

describe("계약금액 단위 환산 · 조 단위 계약", () => {
  it("백만원 단위 표를 원으로 바꿔 1조 이상이면 조 단위 + 단일 공급계약", () => {
    const text = doc(
      table([
        ["1. 판매ㆍ공급계약 내용", "LNG 운반선 4척 건조"],
        ["2. 계약내역", "계약금액(백만원)", "1,234,500"],
        ["", "최근매출액(백만원)", "2,561,000"],
        ["", "매출액대비(%)", "48.2"],
        ["3. 계약상대", "Qatar Energy"],
      ]),
    );
    const r = judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "한화오션", text });
    expect(r.meta.amountKrw).toBe(1_234_500_000_000);
    expect(r.meta.salesRatioPct).toBe(48.2);
    expect(r.meta.counterparty).toBe("Qatar Energy");
    expect(r.tags).toEqual(expect.arrayContaining(["TRILLION_CONTRACT", "SUPPLY_CONTRACT"]));
    expect(formatKrwCompact(r.meta.amountKrw!)).toBe("1.2조원");
    expect(buildHeadline("단일판매ㆍ공급계약체결", r.meta)).toBe("단일판매ㆍ공급계약체결 (1.2조원 · 매출 대비 48.2%)");
    expect(defaultImpact(r.tags)).toBe("POSITIVE");
  });

  it("'단위 : 억원' 선언과 원 단위 표기도 읽는다", () => {
    const eok = doc("<P>(단위 : 억원)</P>", table([["확정 계약금액", "12,000"]]));
    expect(judgeDisclosure({ report_nm: "수주공시", stock_name: "가", text: eok }).meta.amountKrw).toBe(1.2e12);
    const won = doc(table([["계약금액 총액(원)", "15,000,000,000"], ["매출액대비(%)", "3.1"]]));
    const r = judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "가", text: won });
    expect(r.meta.amountKrw).toBe(15_000_000_000);
    expect(r.tags).toEqual(["SUPPLY_CONTRACT"]); // 100억 이상이라 비율 3.1% 여도 통과
  });

  it("소액·저비율 계약과 외화 표기 줄은 걸러진다", () => {
    const small = doc(table([["계약금액(원)", "900,000,000"], ["매출액대비(%)", "2.5"]]));
    expect(judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "가", text: small }).tags).toEqual([]);
    const usd = doc(table([["계약금액(USD)", "2,000,000,000"]]));
    expect(judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "가", text: usd }).meta.amountKrw).toBeNull();
  });
});

describe("제3자배정 유상증자", () => {
  const capital = table([
    ["4. 자금조달의 목적", "시설자금 (원)", "5,000,000,000"],
    ["", "운영자금 (원)", "7,000,000,000"],
    ["", "채무상환자금 (원)", "-"],
  ]);
  it("증자방식이 제3자배정이면 태그 + 조달 금액 합계", () => {
    const text = doc(table([["5. 증자방식", "제3자배정증자"]]), capital);
    const r = judgeDisclosure({ report_nm: "주요사항보고서(유상증자결정)", stock_name: "가", text });
    expect(r.tags).toEqual(["THIRD_PARTY_CAP"]);
    expect(r.meta.amountKrw).toBe(12_000_000_000);
    expect(r.meta.allotmentType).toBe("제3자배정증자");
    expect(defaultImpact(r.tags)).toBe("NEUTRAL");
    expect(codeSummary(r.tags, r.meta)).toContain("120억원");
  });
  it("주주배정·일반공모는 제외", () => {
    const text = doc(table([["5. 증자방식", "주주배정후 실권주 일반공모"]]), capital);
    expect(judgeDisclosure({ report_nm: "주요사항보고서(유상증자결정)", stock_name: "가", text }).tags).toEqual([]);
  });
});

describe("대규모 자사주", () => {
  it("취득 예정 금액 100억 이상", () => {
    const text = doc(table([["1. 취득예정주식(주)", "보통주식", "1,000,000"], ["2. 취득예정금액(원)", "보통주식", "30,000,000,000"]]));
    const r = judgeDisclosure({ report_nm: "주요사항보고서(자기주식취득결정)", stock_name: "가", text });
    expect(r.tags).toEqual(["BIG_BUYBACK"]);
    expect(r.meta.buybackType).toBe("ACQUIRE");
    expect(buildChips(r.meta)[0]).toEqual({ label: "취득 금액", value: "300억원" });
  });
  it("금액이 작아도 발행주식총수 대비 1.5% 이상이면 통과", () => {
    const text = doc(table([["취득예정주식(주)", "보통주식", "200,000"], ["취득예정금액(원)", "보통주식", "2,000,000,000"], ["발행주식총수", "10,000,000"]]));
    const r = judgeDisclosure({ report_nm: "주요사항보고서(자기주식취득결정)", stock_name: "가", text });
    expect(r.meta.sharesRatioPct).toBe(2);
    expect(r.tags).toEqual(["BIG_BUYBACK"]);
  });
  it("소각은 50억 이상이면 통과, 30억 취득은 탈락", () => {
    const cancel = doc(table([["1. 소각할 주식의 종류와 수", "보통주식(주)", "300,000"], ["2. 발행주식총수", "보통주식(주)", "100,000,000"], ["4. 소각예정금액(원)", "6,000,000,000"]]));
    const r = judgeDisclosure({ report_nm: "주식소각결정", stock_name: "가", text: cancel });
    expect(r.meta.buybackType).toBe("CANCEL");
    expect(r.tags).toEqual(["BIG_BUYBACK"]);
    const small = doc(table([["2. 취득예정금액(원)", "보통주식", "3,000,000,000"]]));
    expect(judgeDisclosure({ report_nm: "주요사항보고서(자기주식취득결정)", stock_name: "가", text: small }).tags).toEqual([]);
  });
});

describe("바이오 기술이전 · 빅테크/빅파마", () => {
  it("빅파마 상대방 기술이전 계약은 두 태그 모두", () => {
    const text = doc(
      table([
        ["1. 제목", "기술이전 계약 체결"],
        ["2. 주요내용", "당사는 Eli Lilly and Company 와 비만 치료제 후보물질의 글로벌 라이선스 아웃 계약을 체결함. 마일스톤 포함"],
      ]),
    );
    const r = judgeDisclosure({ report_nm: "투자판단관련주요경영사항(기술이전계약체결)", stock_name: "가바이오", text });
    expect(r.tags).toEqual(expect.arrayContaining(["BIO_TECH", "BIG_TECH_PHARMA"]));
    expect(r.meta.partners).toEqual(["일라이릴리"]);
  });
  it("임상 중단 공시는 바이오 태그 없음", () => {
    const text = doc(table([["주요내용", "임상시험계획승인 받은 과제의 임상 중단"]]));
    expect(judgeDisclosure({ report_nm: "투자판단관련주요경영사항(임상시험중단)", stock_name: "가", text }).tags).not.toContain("BIO_TECH");
  });
  it("애플리케이션은 애플이 아니고, 자기 회사 이름은 상대방이 아님", () => {
    const app = doc(table([["계약상대", "국내 모바일 애플리케이션 개발사"], ["계약금액(원)", "20,000,000,000"]]));
    expect(judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "가", text: app }).meta.partners).toEqual([]);
    const own = doc(table([["계약상대", "삼성전자 미국법인"], ["계약금액(원)", "20,000,000,000"]]));
    expect(judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "삼성전자", text: own }).meta.partners).toEqual([]);
    const sup = judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "가부품", text: own });
    expect(sup.meta.partners).toEqual(["삼성전자"]);
    expect(sup.tags).toEqual(expect.arrayContaining(["SUPPLY_CONTRACT", "BIG_TECH_PHARMA"]));
  });
  it("BMS 는 계약상대 칸에서만 인정 (배터리 관리 시스템 오탐 방지)", () => {
    const battery = doc(table([["판매ㆍ공급계약 내용", "BMS 모듈 공급"], ["계약상대", "국내 완성차"], ["계약금액(원)", "20,000,000,000"]]));
    expect(judgeDisclosure({ report_nm: "단일판매ㆍ공급계약체결", stock_name: "가", text: battery }).meta.partners).toEqual([]);
  });
});

describe("document.xml ZIP 풀기", () => {
  it("본문 XML 을 먼저, 표 칸을 | 로 남긴다", () => {
    const zip = zipSync({
      "20261130000123.xml": strToU8(`<?xml version="1.0" encoding="utf-8"?><BODY>${table([["계약금액(원)", "1,000"]])}</BODY>`),
      "20261130000123_00760.xml": strToU8("<BODY><P>첨부 &amp; 참고</P></BODY>"),
    });
    expect(extractDocumentText(zip)).toBe("계약금액(원) | 1,000\n첨부 & 참고");
    expect(extractDocumentText(new Uint8Array([1, 2, 3]))).toBe("");
  });
});

describe("3년 연속 영업이익 +25% 판정", () => {
  const series = (...amounts: number[]) => amounts.map((amount, i) => ({ year: 2022 + i, amount }));

  it("3구간 모두 25% 이상이면 통과하고 연평균 성장률을 낸다", () => {
    const v = evaluateGrowth(series(100, 131, 194, 289));
    expect(v.qualified).toBe(true);
    expect(v.growth_rates).toEqual([31, 48.09, 48.97]);
    expect(v.cagr_pct).toBeCloseTo(42.47, 1);
  });
  it("한 해라도 25% 미만이거나 적자가 끼면 탈락", () => {
    expect(evaluateGrowth(series(100, 130, 160, 250)).reason).toBe("SLOW_GROWTH");
    expect(evaluateGrowth(series(-50, 100, 200, 400)).reason).toBe("NOT_PROFITABLE");
    expect(evaluateGrowth(series(100, 130, 170)).reason).toBe("MISSING_YEARS");
  });
  it("fnlttMultiAcnt 두 해 응답을 연결(CFS) 우선으로 4개년에 맞춘다", () => {
    const y2025 = opProfitsByCorp(
      [
        { corp_code: "00000001", account_nm: "영업이익", fs_div: "CFS", thstrm_amount: "289", frmtrm_amount: "194", bfefrmtrm_amount: "131" },
        { corp_code: "00000001", account_nm: "영업이익", fs_div: "OFS", thstrm_amount: "10", frmtrm_amount: "9", bfefrmtrm_amount: "8" },
        { corp_code: "00000001", account_nm: "매출액", fs_div: "CFS", thstrm_amount: "9,999" },
      ],
      2025,
    );
    const y2024 = opProfitsByCorp([{ corp_code: "00000001", account_nm: "영업이익(손실)", fs_div: "CFS", thstrm_amount: "194", frmtrm_amount: "131", bfefrmtrm_amount: "100" }], 2024);
    const s = buildOpSeries("00000001", y2025.get("00000001"), y2024.get("00000001"), 2025);
    expect(s?.fs_div).toBe("CFS");
    expect(s?.op_profits).toEqual(series(100, 131, 194, 289).map((p) => ({ ...p })));
    expect(buildOpSeries("00000001", y2025.get("00000001"), undefined, 2025)).toBeNull();
  });
  it("기준 사업연도는 4월부터 작년", () => {
    expect(defaultBaseYear(2026, 11)).toBe(2025);
    expect(defaultBaseYear(2026, 3)).toBe(2024);
  });
});

describe("키워드 뉴스 종목 태깅", () => {
  const stocks = [
    { stock_code: "005380", stock_name: "현대자동차", market: "KOSPI" as const, custom_sector: "자동차" },
    { stock_code: "001500", stock_name: "현대차증권", market: "KOSPI" as const, custom_sector: "금융·지주" },
    { stock_code: "001680", stock_name: "대상", market: "KOSPI" as const, custom_sector: "유통·소비재" },
    { stock_code: "000270", stock_name: "기아", market: "KOSPI" as const, custom_sector: "자동차" },
  ];
  const m = buildStockMatcher(stocks, [["005380", ["현대차"]]]);
  it("긴 이름부터 찾고 일반 낱말 2글자는 빼되 기아는 인정", () => {
    expect(m.match("트럼프 관세 대상서 빠진 현대차증권").map((s) => s.stock_code)).toEqual(["001500"]);
    expect(m.match("트럼프 관세에 현대차·기아 비상").map((s) => s.stock_code)).toEqual(["005380", "000270"]);
  });
  it("키워드가 제목에 없거나 시황·광고 기사는 빼고, 같은 기사는 묶는다", () => {
    const n = (title: string, h: number) => ({ title, press: `P${h}`, published_at: `2026-11-30T0${h}:00:00Z`, url: `https://x/${h}` });
    const c = clusterKeywordNews([
      { keyword: "GLOBAL_DEAL", items: [n("애플, 삼성전자와 반도체 공급계약 체결", 3), n("애플, 삼성전자와 반도체 공급계약…영향은", 2), n("[마감시황] 코스피 상승 마감", 4), n("반도체 협상 타결", 1)] },
    ]);
    expect(c).toHaveLength(1);
    expect(c[0].size).toBe(2);
  });
});

describe("DART 속도 제한기", () => {
  it("동시성·최소 간격을 지키고, 하한(동시성 2·250ms)보다 빠르게 설정해도 고정된다", async () => {
    const lim = new DartRateLimiter({ concurrency: 5, minIntervalMs: 10 });
    expect(lim.concurrency).toBe(2);
    expect(lim.minIntervalMs).toBe(250);
    let active = 0;
    let peak = 0;
    const starts: number[] = [];
    const job = () =>
      lim.run(async () => {
        starts.push(Date.now());
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 30));
        active--;
      });
    await Promise.all([job(), job(), job()]);
    expect(peak).toBeLessThanOrEqual(2);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(240);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(240);
  });
  it("회로가 끊기면 이후 요청을 보내지 않는다", async () => {
    const lim = new DartRateLimiter({ concurrency: 1, minIntervalMs: 250 });
    lim.trip("status 020");
    let called = false;
    await expect(lim.run(async () => (called = true))).rejects.toBeInstanceOf(DartCircuitOpenError);
    expect(called).toBe(false);
  });
});

describe("DART JSON 응답 처리·다시 시도", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** 차례대로 응답을 돌려주는 가짜 fetch */
  function stubFetch(...bodies: { status?: number; body: string }[]) {
    const fn = vi.fn(async () => {
      const b = bodies.shift() ?? { body: "{}" };
      return new Response(b.body, { status: b.status ?? 200 });
    });
    vi.stubGlobal("fetch", fn);
    return fn;
  }
  const ok = JSON.stringify({ status: "000", list: [{ corp_code: "1" }] });

  it("JSON 이 아닌 응답(점검 안내 HTML)은 다시 시도해서 성공하면 그대로 돌려준다", async () => {
    const f = stubFetch({ body: "<html>시스템 점검 중</html>" }, { body: ok });
    const lim = new DartRateLimiter({ concurrency: 1, minIntervalMs: 250 });
    const notes: string[] = [];
    const json = await dartLimitedJson(lim, "k", "x.json", {}, {
      retries: 3,
      delayMs: () => 1,
      onRetry: (n, err) => notes.push(`${n}:${err.cause instanceof Error ? err.cause.message : ""}`),
    });
    expect(json.status).toBe("000");
    expect(f).toHaveBeenCalledTimes(2);
    expect(notes[0]).toContain("시스템 점검 중");
  });
  it("재시도 횟수를 다 쓰면 원래 오류로 실패하고, 기본값(레이더)은 다시 시도하지 않는다", async () => {
    const f = stubFetch({ body: "oops" }, { body: "oops" });
    const lim = new DartRateLimiter({ concurrency: 1, minIntervalMs: 250 });
    await expect(dartLimitedJson(lim, "k", "x.json", {})).rejects.toThrow("Open DART 응답을 읽지 못했어요.");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("XML 로 온 요청 제한(020)은 다시 시도하지 않고 회로를 끊는다", async () => {
    const f = stubFetch({ body: "<result><status>020</status><message>제한</message></result>" }, { body: ok });
    const lim = new DartRateLimiter({ concurrency: 1, minIntervalMs: 250 });
    await expect(dartLimitedJson(lim, "k", "x.json", {}, { retries: 3, delayMs: () => 1 })).rejects.toBeInstanceOf(DartCircuitOpenError);
    expect(f).toHaveBeenCalledTimes(1);
    expect(lim.tripped).toBe(true);
  });
  it("인증키 오류처럼 다시 해도 안 풀리는 오류는 바로 실패한다", async () => {
    const f = stubFetch({ body: JSON.stringify({ status: "010", message: "등록되지 않은 키" }) }, { body: ok });
    const lim = new DartRateLimiter({ concurrency: 1, minIntervalMs: 250 });
    await expect(dartLimitedJson(lim, "k", "x.json", {}, { retries: 3, delayMs: () => 1 })).rejects.toThrow("010");
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("한 해 앞 보고서가 필요한 회사만 고르기", () => {
  const entry = (a: number | undefined, b: number | undefined, c: number) => {
    const m = new Map<number, number>([[2025, c]]);
    if (b !== undefined) m.set(2024, b);
    if (a !== undefined) m.set(2023, a);
    return { CFS: m };
  };
  it("최근 3개년이 모두 흑자이고 두 구간 모두 +25% 이상이면 물어본다", () => {
    expect(needsEarlierYear(entry(100, 130, 170), 2025)).toBe(true);
  });
  it("한 구간이라도 +25% 미만이거나 적자가 있으면 묻지 않는다 (어차피 탈락)", () => {
    expect(needsEarlierYear(entry(100, 120, 170), 2025)).toBe(false);
    expect(needsEarlierYear(entry(-10, 130, 170), 2025)).toBe(false);
    expect(needsEarlierYear(entry(100, 130, 0), 2025)).toBe(false);
  });
  it("기준 연도 실적이 없으면 묻지 않고, 앞 해가 비어 있으면 흑자일 때만 물어본다", () => {
    expect(needsEarlierYear(undefined, 2025)).toBe(false);
    expect(needsEarlierYear(entry(undefined, undefined, 50), 2025)).toBe(true);
    expect(needsEarlierYear(entry(undefined, undefined, -5), 2025)).toBe(false);
  });
  it("물어보지 않은 회사는 4개년 판정에서도 통과할 수 없다", () => {
    // 2022 값이 무엇이든 2024→2025 가 +20% 라 탈락
    expect(evaluateGrowth([2022, 2023, 2024, 2025].map((year, i) => ({ year, amount: [50, 100, 130, 156][i] }))).qualified).toBe(false);
    expect(needsEarlierYear(entry(100, 130, 156), 2025)).toBe(false);
  });
});

describe("여러 회사 묶음이 계속 실패하면 쪼개서 다시 묻기", () => {
  const flaky = () => new UpstreamError("dart", "error", "Open DART 응답을 읽지 못했어요.", { retryable: true });
  const codes = Array.from({ length: 100 }, (_, i) => String(i).padStart(8, "0"));

  it("문제 종목이 든 쪽만 계속 쪼개고, 끝내 안 되는 작은 묶음만 건너뛴다", async () => {
    const bad = codes[37];
    const asked: number[] = [];
    const { rows, skipped } = await fetchSplittingOnError(
      codes,
      async (part) => {
        asked.push(part.length);
        if (part.includes(bad)) throw flaky();
        return part;
      },
      { minSize: 13, maxSkipped: 50 },
    );
    expect(skipped).toContain(bad);
    expect(skipped.length).toBeLessThanOrEqual(13);
    expect(rows.length + skipped.length).toBe(100);
    expect(new Set([...rows, ...skipped]).size).toBe(100);
    expect(asked[0]).toBe(100);
  });
  it("한 번 엉뚱한 응답이 와도 쪼갠 묶음이 성공하면 하나도 빠지지 않는다", async () => {
    let first = true;
    const { rows, skipped } = await fetchSplittingOnError(
      codes,
      async (part, depth) => {
        if (first) {
          first = false;
          expect(depth).toBe(0);
          throw flaky();
        }
        expect(depth).toBe(1);
        return part;
      },
      { minSize: 13, maxSkipped: 5 },
    );
    expect(rows).toHaveLength(100);
    expect(skipped).toHaveLength(0);
  });
  it("건너뛸 종목이 한도를 넘으면(DART 자체가 멈춤) 원래 오류로 실패한다", async () => {
    let calls = 0;
    await expect(
      fetchSplittingOnError(codes, async () => {
        calls++;
        throw flaky();
      }, { minSize: 13, maxSkipped: 5 }),
    ).rejects.toThrow("Open DART 응답을 읽지 못했어요.");
    expect(calls).toBeLessThan(10);
  });
  it("요청 제한 신호는 쪼개지 않고 바로 멈춘다", async () => {
    let calls = 0;
    await expect(
      fetchSplittingOnError(codes, async () => {
        calls++;
        throw new DartCircuitOpenError("status 020");
      }, { minSize: 13, maxSkipped: 50 }),
    ).rejects.toBeInstanceOf(DartCircuitOpenError);
    expect(calls).toBe(1);
  });
});

describe("실제 원문처럼 태그 사이에 줄바꿈이 있는 서식", () => {
  it("거래소 HTML 서식(소문자 태그·span·줄바꿈)에서 계약금액·매출액 대비를 읽음", () => {
    const html = `<html>
<head><style>.xforms td { padding:0 }</style></head>
<body><table>
<tr>
  <td width="147">
    <span style="width:147px">확정 계약금액</span>
  </td>
  <td width="295">
    <span class="xforms_input">12,380,000,000</span>
  </td>
</tr>
<tr>
  <td><span>최근 매출액(원)</span></td>
  <td><span>87,055,847,267</span></td>
</tr>
<tr>
  <td><span>매출액 대비(%)</span></td>
  <td><span>14.22</span></td>
</tr>
</table></body></html>`;
    const r = judgeDisclosure({ report_nm: "[기재정정]단일판매ㆍ공급계약체결", stock_name: "예스티", text: xmlToText(html) });
    expect(r.meta.amountKrw).toBe(12_380_000_000);
    expect(r.meta.salesRatioPct).toBe(14.22);
    expect(r.tags).toContain("SUPPLY_CONTRACT");
  });

  it("정정 공시는 맨 위 정정 전·후 표가 아니라 본문(정정 후) 값을 씀 (리메드·CNT85 실제 형태)", () => {
    const remed = [
      "2. 계약내역 매출액 대비(%) | 8.34 | 21.8",
      "2. 계약내역 계약금액 총액(원) | 3,638,508,000 | 4,043,885,250",
      "확정 계약금액 | 4,043,885,250",
      "계약금액 총액(원) | 4,043,885,250",
      "최근 매출액(원) | 18,550,238,032",
      "매출액 대비(%) | 21.8",
    ].join("\n");
    const a = judgeDisclosure({ report_nm: "[기재정정]단일판매ㆍ공급계약체결(자율공시)", stock_name: "리메드", text: remed });
    expect(a.meta.salesRatioPct).toBe(21.8);
    expect(a.meta.amountKrw).toBe(4_043_885_250);
    expect(a.tags).toContain("SUPPLY_CONTRACT");

    const cnt = [
      "2.계약내역 - 확정 계약금액 - 계약금액 총액(원) - 매출액 대비(%) | 7,466,130,137 7,466,130,137 14.88 | 6,900,722,350 6,900,722,350 13.75",
      "확정 계약금액 | 6,900,722,350",
      "계약금액 총액(원) | 6,900,722,350",
      "매출액 대비(%) | 13.75",
    ].join("\n");
    const b = judgeDisclosure({ report_nm: "[기재정정]단일판매ㆍ공급계약체결", stock_name: "CNT85", text: cnt });
    expect(b.meta.salesRatioPct).toBe(13.75);
    expect(b.meta.amountKrw).toBe(6_900_722_350);
  });

  it("주요사항 XML 서식(TD·TE 사이 줄바꿈, 칸 안 P)에서 자사주 금액을 읽음", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<DOCUMENT><BODY><TABLE><TBODY>
<TR ACOPY="N">
<TD ROWSPAN="2">2. 취득예정금액(원)</TD>
<TD>보통주식</TD>
<TE ALIGN="RIGHT" ACODE="ACQ_AMT">13,003,000,000</TE>
</TR>
<TR>
<TD><P>1. 취득예정주식(주)</P></TD>
<TD>보통주식</TD>
<TE>1,560,000</TE>
</TR>
</TBODY></TABLE></BODY></DOCUMENT>`;
    const r = judgeDisclosure({ report_nm: "주요사항보고서(자기주식취득결정)", stock_name: "동방선기", text: xmlToText(xml) });
    expect(r.meta.amountKrw).toBe(13_003_000_000);
    expect(r.tags).toContain("BIG_BUYBACK");
  });
});
