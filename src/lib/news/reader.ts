import "server-only";
import { JSDOM, VirtualConsole } from "jsdom";
import { Readability } from "@mozilla/readability";
import type { NewsReadResponse } from "@/types";
import { decodeGoogleNewsUrl, isGoogleNewsUrl, pressFromUrl } from "@/lib/adapters/googleNews";
import { SafeFetchError, assertPublicUrl, safeFetchHtml } from "@/lib/net/safeFetch";

/**
 * 읽기 모드: 요청 순간 원문을 가져와 Readability 로 본문만 뽑아 돌려줍니다.
 * 본문은 저장·캐시하지 않고, AI 에도 넣지 않습니다 (화면 표시 전용).
 */

const MIN_TEXT = 200;
const MAX_PARAGRAPHS = 120;
const BLOCK_SELECTOR = "p, h1, h2, h3, h4, h5, li, blockquote, pre, figcaption";

/** Readability 결과 HTML → 문단 텍스트 배열 (HTML 을 그대로 내보내지 않아 XSS 걱정이 없음) */
function toParagraphs(contentHtml: string): string[] {
  const doc = new JSDOM(`<body>${contentHtml}</body>`, { virtualConsole: new VirtualConsole() }).window.document;
  let paras = [...doc.body.querySelectorAll(BLOCK_SELECTOR)]
    .filter((el) => !el.querySelector(BLOCK_SELECTOR))
    .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter((t) => t.length > 0);

  if (paras.join("").length < MIN_TEXT) {
    // <br> 로만 줄을 나눈 기사(국내 언론사에 흔함): <br> 을 줄바꿈으로 바꿔 나눔
    doc.body.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    paras = (doc.body.textContent ?? "")
      .split(/\n+/)
      .map((t) => t.replace(/\s+/g, " ").trim())
      .filter((t) => t.length > 0);
  }
  const out: string[] = [];
  for (const p of paras) if (out.at(-1) !== p) out.push(p);
  return out.slice(0, MAX_PARAGRAPHS);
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
  const paragraphs = toParagraphs(article.content ?? "");
  if (paragraphs.join("").length < MIN_TEXT) {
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
    // "제목 - 한국경제", "제목 | 매일경제" 같은 사이트명 꼬리 제거
    title: (article.title ?? "").replace(new RegExp(`\\s*[-|ㅣ]\\s*${press.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`), "").trim(),
    byline: article.byline?.trim() || null,
    published_at: published && !Number.isNaN(new Date(published).getTime()) ? new Date(published).toISOString() : null,
    paragraphs,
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
