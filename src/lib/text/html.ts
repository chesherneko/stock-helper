/** HTML 태그 제거 + 엔티티 복원 (서버·브라우저 공용) */

const NAMED_ENTITIES: Record<string, string> = {
  quot: '"',
  amp: "&",
  lt: "<",
  gt: ">",
  apos: "'",
  nbsp: " ",
  middot: "·",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  ndash: "–",
  mdash: "—",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, ent: string) => {
    if (ent[0] === "#") {
      const code = ent[1] === "x" || ent[1] === "X" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[ent.toLowerCase()] ?? whole;
  });
}

/** <b> 같은 태그 제거 + 엔티티 복원(이중 인코딩 포함) + 공백 정리 */
export function cleanHtmlText(raw: string | undefined | null): string {
  if (!raw) return "";
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<\/?[a-zA-Z][^>]*>/g, "");
  for (let i = 0; i < 2; i++) s = decodeEntities(s);
  return s.replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/\s+/g, " ").trim();
}

/**
 * 표 칸 같은 짧은 HTML 조각 → 글자. 태그는 공백으로 바꾸고 &nbsp;·&amp; 만 복원 (네이버 시세·개요 표 읽기용).
 * 기사 제목·요약처럼 엔티티가 다양한 글은 cleanHtmlText 를 쓰세요.
 */
export function stripTagsLoose(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
