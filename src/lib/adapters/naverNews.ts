import "server-only";
import type { NewsLink } from "@/types";
import { naverCredentials } from "./env";
import { UpstreamError, fetchWithTimeout } from "./upstream";

/** [Phase 2] 네이버 뉴스 검색 어댑터 (display=10, sort=date) */

export interface NewsItem extends NewsLink {
  description: string;
}

interface RawNaverItem {
  title?: string;
  originallink?: string;
  link?: string;
  description?: string;
  pubDate?: string;
}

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

/** <b>, </b> 등 태그 제거 + HTML 엔티티(&quot; &amp; &#39; &#x27; …) 복원 + 공백 정리 */
export function cleanNaverText(raw: string | undefined): string {
  if (!raw) return "";
  let s = raw.replace(/<\/?[a-zA-Z][^>]*>/g, "");
  // &amp;quot; 처럼 이중 인코딩된 경우까지 두 번 풀어 줍니다.
  for (let i = 0; i < 2; i++) {
    s = s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, ent: string) => {
      if (ent[0] === "#") {
        const code = ent[1] === "x" || ent[1] === "X" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
      }
      return NAMED_ENTITIES[ent.toLowerCase()] ?? whole;
    });
  }
  // 엔티티를 풀고 나서 생긴 태그도 한 번 더 제거
  return s.replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/\s+/g, " ").trim();
}

/** 원문 도메인 → 언론사 이름 (모르면 도메인) */
const PRESS_BY_DOMAIN: Record<string, string> = {
  "hankyung.com": "한국경제",
  "mk.co.kr": "매일경제",
  "sedaily.com": "서울경제",
  "mt.co.kr": "머니투데이",
  "edaily.co.kr": "이데일리",
  "fnnews.com": "파이낸셜뉴스",
  "asiae.co.kr": "아시아경제",
  "heraldcorp.com": "헤럴드경제",
  "hankooki.com": "한국일보",
  "hankookilbo.com": "한국일보",
  "chosun.com": "조선일보",
  "biz.chosun.com": "조선비즈",
  "joongang.co.kr": "중앙일보",
  "donga.com": "동아일보",
  "hani.co.kr": "한겨레",
  "khan.co.kr": "경향신문",
  "yna.co.kr": "연합뉴스",
  "yonhapnewstv.co.kr": "연합뉴스TV",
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
  "sbs.co.kr": "SBS",
  "kbs.co.kr": "KBS",
  "imbc.com": "MBC",
  "jtbc.co.kr": "JTBC",
  "ytn.co.kr": "YTN",
  "mbn.co.kr": "MBN",
  "wowtv.co.kr": "한국경제TV",
  "sbsbiz.co.kr": "SBS Biz",
  "seoul.co.kr": "서울신문",
  "segye.com": "세계일보",
  "kmib.co.kr": "국민일보",
  "munhwa.com": "문화일보",
  "nocutnews.co.kr": "노컷뉴스",
  "ohmynews.com": "오마이뉴스",
  "businesspost.co.kr": "비즈니스포스트",
  "dailian.co.kr": "데일리안",
  "ebn.co.kr": "EBN",
  "naver.com": "네이버뉴스",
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

function safeHttpUrl(u: string | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** 최신순 뉴스 10건 검색 */
export async function searchNews(query: string, display = 10): Promise<NewsItem[]> {
  const cred = naverCredentials();
  if (!cred) {
    throw new UpstreamError(
      "naver",
      "missing_key",
      "네이버 검색 키(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET)가 설정되지 않아 뉴스를 불러올 수 없어요.",
    );
  }
  const qs = new URLSearchParams({ query, display: String(display), start: "1", sort: "date" });
  const res = await fetchWithTimeout("naver", `https://openapi.naver.com/v1/search/news.json?${qs.toString()}`, {
    headers: { "X-Naver-Client-Id": cred.id, "X-Naver-Client-Secret": cred.secret },
  });
  if (res.status === 401 || res.status === 403) {
    throw new UpstreamError("naver", "missing_key", "네이버 검색 키가 올바르지 않거나 뉴스 검색 API 사용 설정이 안 돼 있어요.");
  }
  if (res.status === 429) {
    throw new UpstreamError("naver", "error", "오늘 네이버 뉴스 검색 한도를 넘었어요. 잠시 후 다시 시도해 주세요.");
  }
  if (!res.ok) {
    throw new UpstreamError("naver", "error", `네이버 뉴스 서버 응답 오류(${res.status})예요. 잠시 후 다시 시도해 주세요.`);
  }
  const json = (await res.json().catch(() => null)) as { items?: RawNaverItem[] } | null;
  if (!json) throw new UpstreamError("naver", "error", "네이버 뉴스 응답을 읽지 못했어요.");

  return (json.items ?? []).flatMap((it) => {
    const url = safeHttpUrl(it.originallink) ?? safeHttpUrl(it.link);
    const title = cleanNaverText(it.title);
    if (!url || !title) return [];
    const t = it.pubDate ? new Date(it.pubDate) : null;
    return [
      {
        title,
        description: cleanNaverText(it.description),
        press: pressFromUrl(url),
        published_at: t && !Number.isNaN(t.getTime()) ? t.toISOString() : new Date(0).toISOString(),
        url,
      },
    ];
  });
}

/**
 * 최근 24~48시간 기사를 우선. 48시간 안의 기사가 min 건보다 적으면 그보다 오래된 기사로 채웁니다.
 * 결과는 최신순.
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
