import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("읽기 모드 본문 추출", () => {
  it("기사 HTML 에서 제목과 본문 문단을 뽑음", async () => {
    const { extractArticle } = await import("../src/lib/news/reader");
    const para = "반도체 업황이 회복되면서 관련 종목에 매수세가 몰렸다. 외국인은 사흘 연속 순매수를 이어 갔고 기관도 함께 샀다.";
    const html = `<!doctype html><html><head><title>반도체 강세 - 연합뉴스</title>
      <meta property="og:site_name" content="연합뉴스"></head><body>
      <nav>메뉴 메뉴 메뉴</nav>
      <article><h1>반도체 강세</h1>${Array.from({ length: 8 }, (_, i) => `<p>${i + 1}번째 문단. ${para}</p>`).join("")}</article>
      <footer>저작권</footer></body></html>`;
    const r = extractArticle(html, "https://www.yna.co.kr/view/AKR1");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.title).toBe("반도체 강세");
      expect(r.blocks.filter((b) => b.type === "p").length).toBeGreaterThanOrEqual(5);
    }
  });
});
