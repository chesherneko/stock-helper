import { describe, expect, it } from "vitest";
import type { NewsLink } from "@/types";
import { filterNews, mentionsStock, normalizeTitle, titleSimilarity } from "@/lib/analysis/newsFilter";

const news = (title: string, press: string, hour: number): NewsLink => ({
  title,
  press,
  published_at: `2026-11-28T${String(hour).padStart(2, "0")}:00:00Z`,
  url: `https://example.com/${press}/${hour}`,
});

describe("뉴스 1차 필터", () => {
  it("머리말·기호를 빼고 제목을 비교한다", () => {
    expect(normalizeTitle("[특징주] 삼성전자, 강세!")).toBe("삼성전자 강세");
    expect(titleSimilarity("삼성전자 강세", "삼성전자 강세")).toBe(1);
    expect(titleSimilarity("삼성전자 강세", "현대차 신차 공개")).toBe(0);
  });

  it("종목명은 공백·(주) 표기를 무시하고 찾는다", () => {
    expect(mentionsStock("㈜삼성 전자 실적 발표", ["삼성전자"])).toBe(true);
    expect(mentionsStock("SK하이닉스 신고가", ["삼성전자", "삼전"])).toBe(false);
  });

  it("광고·무관·시황 기사를 빼고, 같은 내용은 한 묶음으로 센다", () => {
    const items = [
      news("삼성전자, 3분기 영업이익 10조 돌파", "A일보", 3),
      news("삼성전자 3분기 영업이익 10조 돌파…시장 기대 웃돌아", "B경제", 2),
      news("[광고] 삼성전자 급등 임박 리딩방 무료 입장", "C광고", 4),
      news("SK하이닉스 신고가 경신", "D뉴스", 5),
      news("[마감시황] 코스피 상승 마감, 삼성전자 강세", "E증권", 6),
      news("삼성전자, 미국 텍사스 공장 착공", "F신문", 1),
    ];
    const r = filterNews(items, ["삼성전자"]);
    expect(r.total).toBe(6);
    expect(r.dropped).toEqual({ unrelated: 1, promo: 1, roundup: 1, duplicate: 1 });
    expect(r.clusters.map((c) => [c.lead.press, c.size, c.presses])).toEqual([
      ["A일보", 2, ["A일보", "B경제"]],
      ["F신문", 1, ["F신문"]],
    ]);
  });
});
