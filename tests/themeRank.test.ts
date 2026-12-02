import { describe, expect, it } from "vitest";
import type { ThemeTag } from "@/types";
import { guessTradeDate, isFinalTradeDate, rankThemes, type RisingStock } from "@/lib/analysis/themeRank";
import { parseThemeListHtml, parseThemeMembersHtml } from "@/lib/adapters/naverThemes";
import { latestTradeDate } from "@/lib/adapters/marketData";

const stock = (code: string, rate: number): RisingStock => ({
  stock_code: code,
  stock_name: `종목${code}`,
  market: "KOSDAQ",
  price: 1000,
  change_pct: rate,
});
const tag = (no: string, name = `테마${no}`): ThemeTag => ({ theme_no: no, theme_name: name });

describe("테마 순위 계산", () => {
  const themesOf = new Map<string, ThemeTag[]>([
    ["000001", [tag("1", "로봇"), tag("2", "2차전지")]],
    ["000002", [tag("1", "로봇")]],
    ["000003", [tag("1", "로봇"), tag("3", "방산")]],
    ["000004", [tag("2", "2차전지")]],
    ["000005", [tag("3", "방산")]],
    ["000006", [tag("4", "게임")]],
  ]);

  it("5% 이상만, 테마 있는 종목만, 여러 테마면 모두 한 번씩, 종목 수 많은 순", () => {
    const r = rankThemes(
      [stock("000001", 12), stock("000002", 5), stock("000003", 7), stock("000004", 9), stock("000005", 6), stock("000006", 4.99), stock("999999", 20)],
      themesOf,
    );
    expect(r.rising_count).toBe(6); // 4.99% 는 빠짐, 테마 없는 999999 는 셈에는 들어감
    expect(r.tagged_count).toBe(5);
    expect(r.themes.map((t) => [t.theme_name, t.count])).toEqual([
      ["로봇", 3],
      ["2차전지", 2],
      ["방산", 2],
    ]);
    expect(r.themes[0].stocks.map((s) => s.stock_code)).toEqual(["000001", "000003", "000002"]);
    expect(r.themes[0].avg_change_pct).toBe(8);
  });

  it("종목 수가 같으면 평균 등락률 높은 테마가 먼저", () => {
    const r = rankThemes([stock("000001", 6), stock("000004", 6), stock("000003", 20), stock("000005", 20)], themesOf);
    expect(r.themes.map((t) => t.theme_name)).toEqual(["방산", "로봇", "2차전지"]); // 평균 20 · 13 · 6
  });

  it("1종목뿐인 테마는 빼고, 같은 종목이 두 번 와도 한 번만 셈", () => {
    const r = rankThemes([stock("000006", 30), stock("000002", 8), stock("000002", 8)], themesOf);
    expect(r.rising_count).toBe(2);
    expect(r.themes).toEqual([]);
  });

  it("업종이 없으면 '기타'", () => {
    const r = rankThemes([stock("000001", 6), stock("000002", 6)], themesOf);
    expect(r.themes[0].stocks[0].custom_sector).toBe("기타");
  });
});

describe("거래일 판단", () => {
  // 2026-12-02(수) KST
  const at = (hhmm: string, day = "2026-12-02") => new Date(`${day}T${hhmm}:00+09:00`);

  it("지난 거래일은 확정, 오늘은 15:40 부터 확정", () => {
    expect(isFinalTradeDate("2026-12-01", at("10:00"))).toBe(true);
    expect(isFinalTradeDate("2026-12-02", at("15:39"))).toBe(false);
    expect(isFinalTradeDate("2026-12-02", at("15:40"))).toBe(true);
  });

  it("날짜를 못 받으면: 평일 9시 이후 오늘, 그 전·주말은 앞 평일", () => {
    expect(guessTradeDate(at("09:30"))).toBe("2026-12-02");
    expect(guessTradeDate(at("08:15"))).toBe("2026-12-01");
    expect(guessTradeDate(at("08:15", "2026-11-30"))).toBe("2026-11-27"); // 월요일 아침 → 금요일
    expect(guessTradeDate(at("12:00", "2026-12-05"))).toBe("2026-12-04"); // 토요일 → 금요일
  });
});

describe("네이버 테마 페이지 읽기", () => {
  it("테마 목록에서 번호·이름 (엔티티 복원, 중복 제거)", () => {
    const html = `
      <table class="type_1 theme"><tr>
        <td class="col_type1"><a href="/sise/sise_group_detail.naver?type=theme&no=536">2차전지(LFP/리튬인산철)</a></td>
        <td class="col_type1"><a href="/sise/sise_group_detail.naver?type=theme&amp;no=12">반도체 &amp; 장비</a></td>
        <td class="col_type1"><a href="/sise/sise_group_detail.naver?type=theme&no=536">2차전지(LFP/리튬인산철)</a></td>
      </tr></table>`;
    expect(parseThemeListHtml(html)).toEqual([
      { theme_no: "536", theme_name: "2차전지(LFP/리튬인산철)" },
      { theme_no: "12", theme_name: "반도체 & 장비" },
    ]);
  });

  it("테마 상세에서 종목 표 안의 종목코드만", () => {
    const html = `
      <div class="aside"><a href="/item/main.naver?code=005930">삼성전자</a></div>
      <table class="type_5"><tbody>
        <tr><td class="name"><div class="name_area"><a href="/item/main.naver?code=247540">에코프로비엠</a></div></td></tr>
        <tr><td class="name"><div class="name_area"><a href="/item/main.naver?code=0088m0">영문코드</a></div></td></tr>
        <tr><td class="name"><div class="name_area"><a href="/item/main.naver?code=247540">에코프로비엠</a></div></td></tr>
      </tbody></table>`;
    expect(parseThemeMembersHtml(html)).toEqual(["247540", "0088M0"]);
  });
});

describe("상승률 순위 날짜", () => {
  it("가장 늦은 시세 날짜", () => {
    expect(
      latestTradeDate({
        stocks: [{ localTradedAt: "2026-12-01T15:30:00+09:00" }, { localTradedAt: "2026-12-02T10:01:00+09:00" }, {}],
      }),
    ).toBe("2026-12-02");
    expect(latestTradeDate({})).toBe("");
  });
});
