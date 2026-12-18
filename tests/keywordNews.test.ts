import { describe, expect, it } from "vitest";
import type { NewsKeyword, NewsLink } from "@/types";
import { KEYWORD_QUERIES, clusterKeywordNews, isExclusiveTitle, maxTrillionInTitle } from "@/lib/analysis/keywordNews";

/** 2026-12-01 구글 뉴스에서 실제로 받은 제목들 */
const accepts = (k: NewsKeyword, title: string) => KEYWORD_QUERIES.find((q) => q.keyword === k)!.accepts(title);

const news = (title: string, hour: number): NewsLink => ({
  title,
  press: "테스트",
  published_at: `2026-12-01T${String(hour).padStart(2, "0")}:00:00Z`,
  url: `https://example.com/${encodeURIComponent(title)}`,
});

describe("키워드 뉴스 — 단독", () => {
  it("제목 맨 앞 머리말만 단독으로 본다", () => {
    expect(isExclusiveTitle("[단독] 유진그룹, 다올투자증권 최대주주로…이병철 회장 지분 인수")).toBe(true);
    expect(isExclusiveTitle("[단독]한진그룹 모태 '정석기업' 지분 경매로")).toBe(true);
    expect(isExclusiveTitle("단독 노동부, '갑질 논란' DL 이해욱 경위 파악...장중 주가 급락")).toBe(true);
    expect(isExclusiveTitle("유진그룹, 다올투증 품나…이병철 회장 측과 단독 협상")).toBe(false);
    expect(isExclusiveTitle("與 내년도 세법개정안 단독 처리…'주가누르기 방지법' 통과")).toBe(false);
    expect(isExclusiveTitle("단독주택 공시가격 발표")).toBe(false);
  });

  it("연예·지방의원 단독 기사는 뺀다", () => {
    expect(accepts("EXCLUSIVE", "[단독] 지석진, 1년만 새 소속사 찾았다…오크컴퍼니 전속계약")).toBe(false);
    expect(accepts("EXCLUSIVE", "[단독] 조장연 여주시의원, 수의계약 수주 업체 ‘겸직 누락·명의 전환’ 의혹")).toBe(false);
    expect(accepts("EXCLUSIVE", "[단독] 삼성생명, 글로벌사업본부 신설…해외 투자 '속도'")).toBe(true);
  });
});

describe("키워드 뉴스 — 조단위 계약", () => {
  it("제목의 조 단위 금액을 읽는다", () => {
    expect(maxTrillionInTitle("네이버 AI 팩토리, 첫 계약 2조원…고객 확보")).toBe(2);
    expect(maxTrillionInTitle("노스롭그루먼, 1.5조원 규모 차세대 사업 수주")).toBe(1.5);
    expect(maxTrillionInTitle("美 AI 기업에 2兆 규모 컴퓨팅 서비스 공급 계약 체결")).toBe(2);
    expect(maxTrillionInTitle("현대엔지니어링, 용인·호남 발전사업 연속 수주... 총 2.3조 원 규모")).toBe(2.3);
    expect(maxTrillionInTitle("1기 신도시 ‘兆 단위 수주전’ 개막")).toBe(1);
    expect(maxTrillionInTitle("가온전선, 美 AI 데이터센터용 배전케이블 540억원 수주")).toBeNull();
    expect(maxTrillionInTitle("상법 제3조 개정안 통과")).toBeNull();
  });

  it("계약·수주 기사만 받고 시장 크기·예산·자사주는 뺀다", () => {
    expect(accepts("MEGA_CONTRACT", "네이버 AI 팩토리, 첫 계약 2조원…고객 확보·가격 방어에 수익성 달렸다")).toBe(true);
    expect(accepts("MEGA_CONTRACT", "온코닉 ‘자큐보’, 中 품목허가 승인…6조원 위식도질환 시장 진출 초읽기")).toBe(false);
    expect(accepts("MEGA_CONTRACT", "출시 2년 만에…국산 신약 ‘자큐보’, 6조원 규모 중국 시장 진출 계약 눈앞")).toBe(false);
    expect(accepts("MEGA_CONTRACT", "삼성重, 1조원 규모 자사주 소각···주주가치 제고")).toBe(false);
    expect(accepts("MEGA_CONTRACT", "경북도의회, 14조원 규모 내년 예산안 심사")).toBe(false);
    expect(accepts("MEGA_CONTRACT", "가온전선, 美 AI 데이터센터용 배전케이블 540억원 수주")).toBe(false);
  });
});

describe("키워드 뉴스 — 기술이전·비만·데이터센터", () => {
  it("기술이전: 대학·정부 계획·수출통제는 뺀다", () => {
    expect(accepts("TECH_TRANSFER", "이수앱지스 8550만달러 기술수출 상대는 美 액티늄")).toBe(true);
    expect(accepts("TECH_TRANSFER", "한국공학대 산학협력단, 기술이전 성과로 지식재산처장 표창")).toBe(false);
    expect(accepts("TECH_TRANSFER", "희토류 이어 발 달린 로봇도 중국, 첨단기술 수출통제 확대")).toBe(false);
  });

  it("비만: 식단·학회 기사는 뺀다", () => {
    expect(accepts("OBESITY", "셀트리온, 4중 작용 비만약 비임상 공개…내년 2분기 첫 투약 목표")).toBe(true);
    expect(accepts("OBESITY", "위고비·마운자로 맞는다면… 영양사 제안 ‘근 손실 대비’ 하루 식단")).toBe(false);
    expect(accepts("OBESITY", "정은진 이대서울병원 교수, 비만학회 최우수 구연상")).toBe(false);
  });

  it("데이터센터: 수주·공급 기사만, 사설·행사·지자체 협약은 뺀다", () => {
    expect(accepts("DATA_CENTER", "가온전선, 美 AI 데이터센터용 배전케이블 540억원 수주")).toBe(true);
    expect(accepts("DATA_CENTER", "[사설] 동해 데이터센터 착공 이후의 과제")).toBe(false);
    expect(accepts("DATA_CENTER", "[데이터센터 서밋 in 충청] AI 데이터센터 구축 병목은 전력")).toBe(false);
    expect(accepts("DATA_CENTER", "포항시, 3조 2천억 원 규모 AI 데이터센터 2단계 투자협약")).toBe(false);
    expect(accepts("DATA_CENTER", "AI 수요 폭증 전망…AI 데이터센터 성장 동력 되나?")).toBe(false);
  });
});

describe("키워드 뉴스 — 묶기", () => {
  const listed = ["가온전선", "셀트리온", "한미약품"];
  const hasStock = (t: string) => listed.some((n) => t.includes(n));

  it("주제 키워드는 상장 종목 이름이 있어야 받는다", () => {
    const out = clusterKeywordNews(
      [
        {
          keyword: "DATA_CENTER",
          items: [news("가온전선, 美 AI 데이터센터용 배전케이블 540억원 수주", 3), news("엠젠솔루션, 장성 폐광산 지하 데이터센터 건설 추진", 2)],
        },
      ],
      hasStock,
    );
    expect(out.map((c) => c.lead.title)).toEqual(["가온전선, 美 AI 데이터센터용 배전케이블 540억원 수주"]);
  });

  it("여러 키워드에 걸리면 앞 순서 키워드에 두고, 빅테크·빅파마 키워드는 종목명이 없어도 받는다", () => {
    const title = "[단독] 한미약품, 비만약 1조원 규모 기술수출 계약";
    const out = clusterKeywordNews(
      [
        { keyword: "EXCLUSIVE", items: [news(title, 5)] },
        { keyword: "OBESITY", items: [news(title, 5)] },
        { keyword: "MEGA_CONTRACT", items: [news(title, 5)] },
        { keyword: "GLOBAL_DEAL", items: [news("아마존, 국내 업체와 AI 서버 공급계약", 4)] },
      ],
      hasStock,
    );
    expect(out.map((c) => c.keyword)).toEqual(["GLOBAL_DEAL", "MEGA_CONTRACT"]);
    expect(out[1].size).toBe(3);
    expect(isExclusiveTitle(out[1].lead.title)).toBe(true);
  });
});
