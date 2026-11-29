import "server-only";
import type { NewsLink } from "@/types";
import { cleanHtmlText } from "@/lib/text/html";
import { UpstreamError, fetchWithTimeout } from "./upstream";

/**
 * [Phase 2] 구글 뉴스 RSS 어댑터 (API 키 불필요).
 * https://news.google.com/rss/search?q=...&hl=ko&gl=KR&ceid=KR:ko
 *
 * 구글 뉴스 링크(news.google.com/rss/articles/...)는 원문으로 가는 중간 주소라서
 * 가능한 경우 원문 URL 로 풀어 둡니다(decodeGoogleNewsUrl).
 */

export interface NewsItem extends NewsLink {
  /** 원문 URL 을 못 풀었을 때 true (url 이 구글 뉴스 주소) */
  via_google: boolean;
}

const GOOGLE_HOST = "news.google.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** 원문 도메인 → 언론사 이름 (RSS <source> 가 없을 때 사용) */
const PRESS_BY_DOMAIN: Record<string, string> = {
  "hankyung.com": "한국경제",
  "mk.co.kr": "매일경제",
  "sedaily.com": "서울경제",
  "mt.co.kr": "머니투데이",
  "edaily.co.kr": "이데일리",
  "fnnews.com": "파이낸셜뉴스",
  "asiae.co.kr": "아시아경제",
  "heraldcorp.com": "헤럴드경제",
  "hankookilbo.com": "한국일보",
  "chosun.com": "조선일보",
  "biz.chosun.com": "조선비즈",
  "joongang.co.kr": "중앙일보",
  "donga.com": "동아일보",
  "hani.co.kr": "한겨레",
  "khan.co.kr": "경향신문",
  "yna.co.kr": "연합뉴스",
  "newsis.com": "뉴시스",
  "news1.kr": "뉴스1",
  "etnews.com": "전자신문",
  "zdnet.co.kr": "지디넷코리아",
  "inews24.com": "아이뉴스24",
  "dt.co.kr": "디지털타임스",
  "ajunews.com": "아주경제",
  "newspim.com": "뉴스핌",
  "thebell.co.kr": "더벨",
  "bizwatch.co.kr": "비즈워치",
  "einfomax.co.kr": "연합인포맥스",
  "wowtv.co.kr": "한국경제TV",
  "sbsbiz.co.kr": "SBS Biz",
  "businesspost.co.kr": "비즈니스포스트",
  "dailian.co.kr": "데일리안",
  "ebn.co.kr": "EBN",
};

export function pressFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\.|^m\./, "");
    const parts = host.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const cand = parts.slice(i).join(".");
      if (PRESS_BY_DOMAIN[cand]) return PRESS_BY_DOMAIN[cand];
    }
    return host;
  } catch {
    return "알 수 없음";
  }
}

export function isGoogleNewsUrl(u: string): boolean {
  try {
    return new URL(u).hostname === GOOGLE_HOST;
  } catch {
    return false;
  }
}

function articleId(googleUrl: string): string | null {
  try {
    const u = new URL(googleUrl);
    if (u.hostname !== GOOGLE_HOST) return null;
    const m = u.pathname.match(/\/(?:rss\/)?articles\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** 옛 형식 ID 는 base64 안에 원문 URL 이 그대로 들어 있음 (네트워크 없이 풀기) */
function decodeLegacyId(id: string): string | null {
  try {
    const buf = Buffer.from(id.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    // 구조: 0x08 0x13 0x22 <길이(varint)> <URL> ...
    if (buf.length > 4 && buf[0] === 0x08 && buf[1] === 0x13 && buf[2] === 0x22) {
      let len = 0;
      let shift = 0;
      let i = 3;
      while (i < buf.length) {
        const b = buf[i++];
        len |= (b & 0x7f) << shift;
        if (!(b & 0x80)) break;
        shift += 7;
      }
      const url = buf.subarray(i, i + len).toString("utf8");
      if (/^https?:\/\/[^/\s]+\.[^/\s]+/.test(url)) return url;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 구글 뉴스 기사 주소 → 원문 URL.
 * 1) 옛 형식은 base64 디코딩, 2) 새 형식(AU_yq…)은 구글 뉴스 페이지의 서명값으로 batchexecute 를 호출.
 * 실패하면 null (호출 측은 구글 링크를 그대로 사용).
 */
export async function decodeGoogleNewsUrl(googleUrl: string, timeoutMs = 5_000): Promise<string | null> {
  const id = articleId(googleUrl);
  if (!id) return null;
  const legacy = decodeLegacyId(id);
  if (legacy) return legacy;

  try {
    const page = await fetchWithTimeout("google", `https://${GOOGLE_HOST}/rss/articles/${id}`, {
      headers: { "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9" },
    }, timeoutMs);
    if (!page.ok) return null;
    const html = await page.text();
    const sig = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
    const ts = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
    if (!sig || !ts) return null;

    const inner = JSON.stringify([
      "garturlreq",
      [["X", "X", ["X", "X"], null, null, 1, 1, "US:en", null, 1, null, null, null, null, null, 0, 1], "X", "X", 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0],
      id,
      Number(ts),
      sig,
    ]);
    const body = new URLSearchParams({ "f.req": JSON.stringify([[["Fbv4je", inner, null, "generic"]]]) });
    const res = await fetchWithTimeout("google", `https://${GOOGLE_HOST}/_/DotsSplashUi/data/batchexecute`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": UA },
      body: body.toString(),
    }, timeoutMs);
    if (!res.ok) return null;
    const text = await res.text();
    const m = text.match(/garturlres\\",\\"(.+?)\\"/);
    if (!m) return null;
    const url = JSON.parse(`"${m[1].replace(/\\\\/g, "\\")}"`) as string;
    return /^https?:\/\//.test(url) && !isGoogleNewsUrl(url) ? url : null;
  } catch {
    return null;
  }
}

function tag(block: string, name: string): string {
  return block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1] ?? "";
}

/** RSS 본문 → 기사 목록 (최신순) */
export function parseGoogleNewsRss(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const block = m[1];
    const link = cleanHtmlText(tag(block, "link"));
    const sourceTag = block.match(/<source(?:\s+url="([^"]*)")?[^>]*>([\s\S]*?)<\/source>/);
    const press = cleanHtmlText(sourceTag?.[2]) || (sourceTag?.[1] ? pressFromUrl(sourceTag[1]) : "알 수 없음");
    let title = cleanHtmlText(tag(block, "title"));
    // 구글 뉴스 제목은 "기사 제목 - 언론사" 형태
    if (press && title.endsWith(` - ${press}`)) title = title.slice(0, -(press.length + 3)).trim();
    if (!title || !/^https?:\/\//.test(link)) continue;

    const t = new Date(cleanHtmlText(tag(block, "pubDate")));
    const legacy = isGoogleNewsUrl(link) ? decodeLegacyId(articleId(link) ?? "") : null;
    items.push({
      title,
      press,
      published_at: Number.isNaN(t.getTime()) ? new Date(0).toISOString() : t.toISOString(),
      url: legacy ?? link,
      via_google: !legacy && isGoogleNewsUrl(link),
    });
  }
  return items.sort((a, b) => b.published_at.localeCompare(a.published_at));
}

/** 종목명(여러 이름이면 OR)으로 최근 7일 기사 검색 (최신순, 최대 limit 건) */
export async function searchNews(names: string[], limit = 30): Promise<NewsItem[]> {
  const terms = names.slice(0, 3).map((n) => `"${n.replace(/"/g, "")}"`);
  return searchNewsQuery(`${terms.length > 1 ? `(${terms.join(" OR ")})` : terms[0]} when:7d`, limit);
}

/** 구글 뉴스 검색어를 그대로 써서 검색 (최신순, 최대 limit 건). 예: "뉴욕증시 마감 when:1d" */
export async function searchNewsQuery(q: string, limit = 30): Promise<NewsItem[]> {
  const qs = new URLSearchParams({ q, hl: "ko", gl: "KR", ceid: "KR:ko" });
  const res = await fetchWithTimeout("google", `https://${GOOGLE_HOST}/rss/search?${qs.toString()}`, {
    headers: { "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9" },
  });
  if (res.status === 429 || res.status === 503) {
    throw new UpstreamError("google", "error", "구글 뉴스 요청이 잠시 많아 뉴스를 건너뛰었어요. 몇 분 뒤 새로고침해 주세요.");
  }
  if (!res.ok) {
    throw new UpstreamError("google", "error", `구글 뉴스 응답 오류(${res.status})로 뉴스를 건너뛰었어요.`);
  }
  return parseGoogleNewsRss(await res.text()).slice(0, limit);
}

/** 화면에 보여줄 기사들의 구글 링크를 원문 링크로 풀기 (실패한 건은 구글 링크 유지) */
export async function resolveOriginalUrls(items: NewsItem[]): Promise<NewsItem[]> {
  return Promise.all(
    items.map(async (n) => {
      if (!n.via_google) return n;
      const original = await decodeGoogleNewsUrl(n.url, 4_000);
      return original ? { ...n, url: original, via_google: false } : n;
    }),
  );
}

/**
 * 최근 24~48시간 기사를 우선. 48시간 안의 기사가 min 건보다 적으면 그보다 오래된 기사로 채웁니다.
 */
export function preferRecent<T extends NewsLink>(items: T[], now = Date.now(), min = 3): T[] {
  const sorted = [...items].sort((a, b) => b.published_at.localeCompare(a.published_at));
  const within = (h: number) => sorted.filter((n) => now - new Date(n.published_at).getTime() <= h * 3600_000);
  const d1 = within(24);
  if (d1.length >= min) return d1;
  const d2 = within(48);
  if (d2.length >= min) return d2;
  return sorted;
}
