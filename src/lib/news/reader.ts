import "server-only";
import { JSDOM, VirtualConsole } from "jsdom";
import { Readability } from "@mozilla/readability";
import type { ArticleBlock, NewsReadResponse } from "@/types";
import { decodeEntities } from "@/lib/text/html";
import { decodeGoogleNewsUrl, isGoogleNewsUrl, pressFromUrl } from "@/lib/adapters/googleNews";
import { SafeFetchError, assertPublicUrl, safeFetchHtml } from "@/lib/net/safeFetch";

/**
 * 읽기 모드: 요청 순간 원문을 가져와 Readability 로 본문만 뽑아 돌려줍니다.
 * 본문은 저장·캐시하지 않습니다. 기사별 AI 요약(articleSummary.ts)만 사용자가 기사를 열 때 이 본문을 씁니다.
 */

const MIN_TEXT = 200;
const MAX_BLOCKS = 150;
const BLOCK_SELECTOR = "p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, figcaption";
const MAX_IMAGES = 12;
/** 로고·아이콘·광고·추적 픽셀 같은 본문 아닌 이미지 */
const NON_CONTENT_IMG_RE = /(logo|icon|btn|button|banner|\/ads?\/|[_-]ad[_.-]|adsense|tracking|pixel|spacer|blank\.|emoticon|sns_|share|profile|reporter|byline|thumb_s)/i;

/** 사진 주소: 지연 로딩 속성까지 보고, http(s) 절대 주소만 */
function imageSrc(img: Element, baseUrl: string): string | null {
  const cand =
    img.getAttribute("data-src") ||
    img.getAttribute("data-original") ||
    img.getAttribute("data-lazy-src") ||
    img.getAttribute("src") ||
    "";
  if (!cand || cand.startsWith("data:")) return null;
  try {
    const u = new URL(cand, baseUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (NON_CONTENT_IMG_RE.test(u.pathname)) return null;
    const w = Number(img.getAttribute("width"));
    const h = Number(img.getAttribute("height"));
    if ((w && w < 120) || (h && h < 80)) return null; // 작은 아이콘
    if (u.protocol === "http:") u.protocol = "https:"; // 혼합 콘텐츠 방지
    return u.toString();
  } catch {
    return null;
  }
}

/** 언론사 화면 부품에서 섞여 들어오는 문구 (글자 크기 버튼, 공유, 저작권 안내 등) */
const JUNK_RE =
  /(글자\s*크기|본문\s*내용은\s*이|폰트\s*(크기|변경)|인쇄하기|프린트|공유하기|스크랩|URL\s*복사|기사\s*제보|구독하기|좋아요|무단\s*(전재|복제|배포)|재배포\s*금지|저작권자|copyright|all rights reserved|기사를\s*추천|많이\s*본\s*뉴스|관련\s*기사)/i;
/** 기사 아래 감정 반응 버튼: "슬퍼요 0개", "좋아요 12", "후속기사 원해요" */
const REACTION_RE =
  /^((좋아요|슬퍼요|화나요|훈훈해요|놀라워요|기뻐요|응원해요|궁금해요|최고예요|추천해요|싫어요|공감|비공감|흥미진진|후속\s*기사\s*원해요|화이팅|팬이에요|감동이에요)\s*\d*\s*개?\s*)+$/;
/** "홍길동 기자", "홍길동 기자 hong@ex.com" 처럼 기자 이름만 있는 줄 */
const REPORTER_RE = /^[가-힣]{2,4}\s*(기자|특파원|에디터|객원기자|선임기자)(\s*[\w.+-]+@[\w.-]+)?\s*$/;
/** ◇소제목, ■소제목, 【소제목】 같은 국내 기사 소제목 */
const HEADING_RE = /^\s*([◇◆■□▶▷●○▲△◈★☆]|【|\[(?!사진|그래픽|자료|표))/;
/** 사진·표 설명: "… @ 삼성전자", "사진=연합뉴스", "자료=…" */
const CAPTION_RE = /(^@\s|\s@\s?\S[^.。]*$|(사진|자료|그래픽|출처|제공)\s*=|^\(?(사진|그래픽|표)\)?\s|ⓒ)/;

function classify(tag: string, text: string): "p" | "h" | "caption" | "quote" {
  if (tag === "FIGCAPTION") return "caption";
  if (/^H[1-6]$/.test(tag)) return "h";
  if (tag === "BLOCKQUOTE") return "quote";
  const len = Array.from(text).length;
  if (len <= 40 && HEADING_RE.test(text)) return "h";
  if (len <= 160 && CAPTION_RE.test(text)) return "caption";
  return "p";
}

/** Readability 결과 HTML → 텍스트 덩어리 배열 (HTML 을 그대로 내보내지 않아 XSS 걱정이 없음) */
function toBlocks(
  contentHtml: string,
  title: string,
  byline: string | null,
  baseUrl: string,
): { blocks: ArticleBlock[]; reporter: string | null } {
  const doc = new JSDOM(`<body>${contentHtml}</body>`, { virtualConsole: new VirtualConsole() }).window.document;
  const clean = (t: string) => decodeEntities(t.replace(/\s+/g, " ")).trim();
  // 사진은 문서 순서대로 끼워 넣기 위해 글 덩어리와 함께 훑음
  let raw: { tag: string; text: string; src?: string; alt?: string }[] = [];
  for (const el of doc.body.querySelectorAll(`${BLOCK_SELECTOR}, img`)) {
    if (el.tagName === "IMG") {
      const src = imageSrc(el, baseUrl);
      if (src) raw.push({ tag: "IMG", text: "", src, alt: clean(el.getAttribute("alt") ?? "") });
      continue;
    }
    if (el.querySelector(BLOCK_SELECTOR)) continue;
    const text = clean(el.textContent ?? "");
    if (text) raw.push({ tag: el.tagName, text });
  }
  const images = raw.filter((b) => b.tag === "IMG");

  if (raw.map((b) => b.text).join("").length < MIN_TEXT) {
    // 이 경우 사진 위치를 알 수 없어 본문 맨 앞에 모아 둠
    // <br> 로만 줄을 나눈 기사(국내 언론사에 흔함): <br> 을 줄바꿈으로 바꿔 나눔
    doc.body.querySelectorAll("figcaption").forEach((fc) => fc.prepend("\n@ "));
    doc.body.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    raw = (doc.body.textContent ?? "")
      .split(/\n+/)
      .map((t) => ({ tag: "P", text: clean(t) }))
      .filter((b) => b.text.length > 0);
    raw = [...images, ...raw];
  }

  const titleKey = title.replace(/\s+/g, "");
  const bylineKey = byline?.replace(/\s+/g, "") ?? "";
  const out: ArticleBlock[] = [];
  let reporter: string | null = null;
  const seenImg = new Set<string>();
  for (const { tag, text, src, alt } of raw) {
    if (tag === "IMG" && src) {
      if (seenImg.has(src) || seenImg.size >= MAX_IMAGES) continue;
      seenImg.add(src);
      out.push({ type: "img", src, alt: alt ?? "" });
      continue;
    }
    const key = text.replace(/\s+/g, "");
    if (Array.from(key).length <= 2) continue; // "가", "+" 같은 버튼 글자
    if (key === titleKey || (bylineKey && key === bylineKey)) continue;
    if (REPORTER_RE.test(text)) {
      reporter ??= text; // 본문 속 기자 이름 줄은 빼고 머리말로 옮김
      continue;
    }
    if (Array.from(text).length <= 80 && JUNK_RE.test(text)) continue;
    if (REACTION_RE.test(text)) continue;
    const last = out.at(-1);
    if (last && last.type !== "img" && last.text === text) continue;
    out.push({ type: classify(tag, text), text });
  }
  // 끝에 남은 소제목(본문 없음)은 버림
  while (out.at(-1)?.type === "h") out.pop();
  return { blocks: out.slice(0, MAX_BLOCKS), reporter };
}

/** HTML → 읽기 모드 응답 (네트워크 없음, 순수 추출) */
export function extractArticle(html: string, finalUrl: string): NewsReadResponse {
  const dom = new JSDOM(html, { url: finalUrl, virtualConsole: new VirtualConsole() });
  const doc = dom.window.document;
  const published = doc
    .querySelector('meta[property="article:published_time"], meta[name="article:published_time"]')
    ?.getAttribute("content");
  const article = new Readability(doc, { charThreshold: 300 }).parse();
  const press = article?.siteName?.trim() || pressFromUrl(finalUrl);
  if (!article) {
    return { ok: false, url: finalUrl, press, message: "이 기사는 본문을 자동으로 찾지 못했어요." };
  }
  // "제목 - 한국경제", "제목 | 매일경제" 같은 사이트명 꼬리 제거
  const pressRe = press.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const title = decodeEntities(article.title ?? "")
    .replace(new RegExp(`\\s*[-|ㅣ]\\s*${pressRe}\\s*$`), "")
    .trim();
  const byline = article.byline ? decodeEntities(article.byline).replace(/\s+/g, " ").trim() || null : null;
  const { blocks, reporter } = toBlocks(article.content ?? "", title, byline, finalUrl);
  const bodyLength = blocks
    .map((b) => (b.type === "p" || b.type === "quote" ? b.text : ""))
    .join("").length;
  if (bodyLength < MIN_TEXT) {
    return {
      ok: false,
      url: finalUrl,
      press,
      message: "본문이 거의 없어요. 유료 기사이거나 로그인이 필요한 기사일 수 있어요.",
    };
  }
  return {
    ok: true,
    url: finalUrl,
    press,
    title,
    byline: byline ?? reporter,
    published_at: published && !Number.isNaN(new Date(published).getTime()) ? new Date(published).toISOString() : null,
    blocks,
  };
}

export async function readArticle(rawUrl: string): Promise<NewsReadResponse> {
  try {
    assertPublicUrl(rawUrl);
  } catch (e) {
    return { ok: false, url: rawUrl, press: null, message: e instanceof Error ? e.message : "열 수 없는 주소예요." };
  }

  // 구글 뉴스 중간 링크면 원문 주소로 풀기
  let target = rawUrl;
  if (isGoogleNewsUrl(rawUrl)) {
    const original = await decodeGoogleNewsUrl(rawUrl, 5_000);
    if (!original) {
      return { ok: false, url: rawUrl, press: null, message: "구글 뉴스에서 원문 주소를 찾지 못했어요." };
    }
    target = original;
  }

  try {
    const { finalUrl, html } = await safeFetchHtml(target);
    return extractArticle(html, finalUrl);
  } catch (e) {
    if (!(e instanceof SafeFetchError)) console.warn("[reader] unexpected", e);
    return {
      ok: false,
      url: target,
      press: pressFromUrl(target),
      message: e instanceof SafeFetchError ? e.message : "원문을 가져오는 중 문제가 생겼어요.",
    };
  }
}
