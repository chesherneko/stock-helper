import { describe, expect, it } from "vitest";
import type { NewsLink } from "@/types";
import { filterNews } from "@/lib/analysis/newsFilter";
import { isIndirectTitle, pickSurgeNews, surgeNewsLabel, surgeNewsTiming, tagSurgeNews } from "@/lib/analysis/surgeNews";

/** KST "MM-DD HH:MM" → ISO */
const at = (md: string) => new Date(`2026-${md.replace(" ", "T")}:00+09:00`).toISOString();
const news = (md: string, title: string, press: string): NewsLink => ({ title, press, published_at: at(md), url: `https://example.com/${press}/${md}` });
const NAMES = ["미래에셋생명"];

// 2026-12-01 미래에셋생명 상한가 날 실제 구글 뉴스 제목 (일부)
const MIRAE: NewsLink[] = [
  news("11-30 20:00", "미래에셋생명, 보험·투자 시너지…‘한국형 버크셔’ 속도", "FETV"),
  news("11-30 16:26", "미래에셋생명, 3분기 킥스비율 148.5%…자본건전성 관리 과제", "팝콘뉴스"),
  news("12-01 09:07", "[월간 보험업계기상도]11월 보험업계, 교보생명 ‘하락 전환’…미래에셋생명 ‘부담 지속’", "NSP통신"),
  news("12-01 10:17", "[장중수급포착] 미래에셋생명, 외국인 7일 연속 순매수행진... 주가 +14.17%", "뉴스핌"),
  news("12-01 11:30", "[장중수급포착] 미래에셋생명, 외국인/기관 동시 순매수… 주가 +15.00%", "뉴스핌"),
  news("12-01 14:46", "[특징주] 미래에셋생명, 증안펀드·3분기 실적에 장 후반 上 기록", "아주경제"),
  news("12-01 16:19", "\"미래에셋생명 이어 한화생명도\" … 고객·설계사 288명 개인정보 유출", "뉴데일리 경제"),
  news("12-01 17:24", "[전망] 미래에셋생명, 자진 상장폐지 초읽기?…\"증여보다 중복상장·자산운용 IPO 포석, 주식교환 변수\"", "메디컬투데이"),
  news("12-01 20:15", "[마감분석] 미래에셋생명, 상한가인 23,400원에 장 마감", "통신사"),
  news("12-02 10:30", "미래에셋생명, 이틀째 강세", "다음날 장중"),
];

describe("급등 기사 시점", () => {
  it("급등한 날 장 전·장중·장 마감 뒤와 다음 날 장 전을 나누고, 다음 날 장이 열린 뒤 기사는 뺀다", () => {
    expect(surgeNewsTiming(at("11-30 20:00"), "2026-12-01")).toBe("before");
    expect(surgeNewsTiming(at("12-01 08:30"), "2026-12-01")).toBe("pre");
    expect(surgeNewsTiming(at("12-01 14:46"), "2026-12-01")).toBe("intraday");
    expect(surgeNewsTiming(at("12-01 17:24"), "2026-12-01")).toBe("after");
    expect(surgeNewsTiming(at("12-02 07:00"), "2026-12-01")).toBe("next");
    expect(surgeNewsTiming(at("12-02 10:30"), "2026-12-01")).toBeNull();
  });

  it("금요일 급등이면 주말 기사와 월요일 장 전 기사까지 쓴다", () => {
    // 2026-11-27 은 금요일
    expect(surgeNewsTiming(at("11-28 12:00"), "2026-11-27")).toBe("next");
    expect(surgeNewsTiming(at("11-30 08:00"), "2026-11-27")).toBe("next");
    expect(surgeNewsTiming(at("11-30 09:30"), "2026-11-27")).toBeNull();
  });
});

describe("급등 기사 종류", () => {
  it("주가 기사·전망 기사·다른 회사 중심 기사를 가른다", () => {
    const t = (title: string) => tagSurgeNews(title, at("12-01 15:00"), NAMES, "2026-12-01")!;
    expect(t("[특징주] 미래에셋생명, 증안펀드·3분기 실적에 장 후반 上 기록")).toMatchObject({ move: true, speculative: false });
    expect(t("[전망] 미래에셋생명, 자진 상장폐지 초읽기?")).toMatchObject({ move: false, speculative: true });
    expect(t("미래에셋생명, 상한가 갈까?")).toMatchObject({ move: false, speculative: true });
    expect(isIndirectTitle("\"미래에셋생명 이어 한화생명도\" … 개인정보 유출", NAMES)).toBe(true);
    expect(isIndirectTitle("미래에셋생명, 외국인 순매수", NAMES)).toBe(false);
  });

  it("표시 글자에 시점과 종류를 함께 쓴다", () => {
    const tag = tagSurgeNews("[특징주] 미래에셋생명 上", at("12-01 14:46"), NAMES, "2026-12-01")!;
    expect(surgeNewsLabel(tag, at("12-01 14:46"))).toBe("당일 장중 14:46 · 주가 기사");
  });
});

describe("급등 이유 기사 고르기 (미래에셋생명 2026-12-01)", () => {
  const picked = pickSurgeNews(filterNews(MIRAE, NAMES).clusters, NAMES, "2026-12-01", 7);
  const titles = picked.map((p) => p.news.title);

  it("이유가 적힌 당일 특징주 기사를 맨 앞에 둔다", () => {
    expect(titles[0]).toContain("증안펀드·3분기 실적");
  });

  it("당일 주가 기사들을 먼저 넣고, 자리가 모자라면 전망·추측 기사부터 뺀다", () => {
    expect(picked.slice(0, 3).every((p) => p.tag.move)).toBe(true);
    expect(titles.some((t) => t.includes("자진 상장폐지"))).toBe(false);
    // 자리가 넉넉하면 들어가되 맨 뒤쪽
    const all = pickSurgeNews(filterNews(MIRAE, NAMES).clusters, NAMES, "2026-12-01", 20);
    const spec = all.findIndex((p) => p.news.title.includes("자진 상장폐지"));
    expect(spec).toBeGreaterThanOrEqual(all.length - 2);
  });

  it("다음 날 장중 기사는 넣지 않는다", () => {
    expect(titles.some((t) => t.includes("이틀째"))).toBe(false);
  });
});
