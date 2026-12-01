import "server-only";
import { createHash } from "node:crypto";
import type { NewsKeyword, RadarNewsItem, RadarNewsResponse, StockSearchItem } from "@/types";
import { NEWS_KEYWORDS, NEWS_KEYWORD_LABEL } from "@/types";
import { geminiApiKeys } from "@/lib/adapters/env";
import { summarizeKeywordNews } from "@/lib/adapters/gemini";
import { searchNewsQuery, type NewsItem } from "@/lib/adapters/googleNews";
import { UpstreamError } from "@/lib/adapters/upstream";
import { KEYWORD_QUERIES, buildStockMatcher, clusterKeywordNews, codeNewsSummary, isExclusiveTitle } from "@/lib/analysis/keywordNews";
import { aliasEntries } from "@/lib/analysis/stockAliases";
import { type NewsRow, getMeta, listNews, pruneNews, saveMeta, tryLockMeta, upsertNews } from "@/lib/repo/radar";
import { listAllStocks } from "@/lib/repo/stocks";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * [공시·테마 레이더] 키워드 뉴스 (SPEC_RADAR 4.2).
 * 15분 쿨다운(새로고침 버튼은 3분)으로 구글 뉴스 RSS 키워드별 검색어 수집 → 광고·시황·중복·키워드 규칙 거르기 →
 * stock_master 종목명 자동 태깅(주제 키워드는 종목명이 있어야 인정) → 새 기사만 Gemini 1번 묶음 요약. 48시간 지난 기사는 지움.
 */

export const NEWS_COOLDOWN_MS = 15 * 60_000;
const FORCE_COOLDOWN_MS = 3 * 60_000;
const RETAIN_MS = 48 * 60 * 60_000;
const PER_QUERY = 30;
const AI_BATCH = 30;
/** 화면에 보낼 키워드별 최대 기사 수 */
const PER_KEYWORD_SHOWN = 20;
const LOCK_MS = 60_000;

export function newsId(url: string): string {
  return createHash("sha256").update(url).digest("hex").slice(0, 24);
}

function parseStocks(raw: unknown): StockSearchItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is StockSearchItem => typeof s?.stock_code === "string" && typeof s?.stock_name === "string")
    .map((s) => ({ stock_code: s.stock_code, stock_name: s.stock_name, market: s.market ?? "UNKNOWN", custom_sector: s.custom_sector || "기타" }));
}

function toItem(r: NewsRow): RadarNewsItem {
  const stocks = parseStocks(r.matched_stocks);
  const keyword = (NEWS_KEYWORDS as readonly string[]).includes(r.keyword_tag) ? (r.keyword_tag as NewsKeyword) : "GLOBAL_DEAL";
  return {
    id: r.id,
    keyword,
    title: r.title,
    url: r.link,
    press: r.publisher ?? "알 수 없음",
    published_at: new Date(r.published_at).toISOString(),
    cluster_count: r.cluster_count,
    exclusive: isExclusiveTitle(r.title),
    stocks,
    summary: r.ai_summary ?? codeNewsSummary(stocks),
    ai_generated: !!r.ai_summary,
  };
}

async function refresh(): Promise<string[]> {
  const notices: string[] = [];
  const now = Date.now();
  const since = new Date(now - RETAIN_MS).toISOString();

  const settled = await Promise.allSettled(KEYWORD_QUERIES.map((q) => searchNewsQuery(q.query, PER_QUERY)));
  const byKeyword: { keyword: NewsKeyword; items: NewsItem[] }[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") byKeyword.push({ keyword: KEYWORD_QUERIES[i].keyword, items: s.value });
    else notices.push(`'${NEWS_KEYWORD_LABEL[KEYWORD_QUERIES[i].keyword]}' 뉴스를 받지 못했어요.`);
  });
  if (!byKeyword.length) {
    notices.splice(0, notices.length, "구글 뉴스에 연결하지 못해 저장된 기사만 보여드려요.");
    return notices;
  }

  const matcher = buildStockMatcher(await listAllStocks(), aliasEntries());
  const clusters = clusterKeywordNews(byKeyword, (title) => matcher.match(title, 1).length > 0).filter(
    (c) => c.lead.published_at >= since,
  );
  const existing = new Map((await listNews(since)).map((r) => [r.id, r]));

  const rows: NewsRow[] = clusters.map((c) => {
    const id = newsId(c.lead.url);
    const prev = existing.get(id);
    return {
      id,
      keyword_tag: c.keyword,
      title: c.lead.title,
      link: c.lead.url,
      publisher: c.lead.press,
      published_at: c.lead.published_at,
      cluster_count: Math.max(c.size, prev?.cluster_count ?? 1),
      matched_stocks: matcher.match(c.lead.title),
      ai_summary: prev?.ai_summary ?? null,
      created_at: prev?.created_at ?? new Date().toISOString(),
    };
  });

  // 새 기사(또는 지난번 AI 가 실패한 기사)만 묶어서 1번 요약
  const needAi = rows.filter((r) => !r.ai_summary).slice(0, AI_BATCH);
  if (needAi.length && geminiApiKeys().length) {
    try {
      const out = await summarizeKeywordNews(
        needAi.map((r, i) => ({
          index: i + 1,
          keyword: NEWS_KEYWORD_LABEL[r.keyword_tag as NewsKeyword] ?? r.keyword_tag,
          title: r.title,
          press: r.publisher ?? "",
          stocks: parseStocks(r.matched_stocks).map((s) => s.stock_name),
        })),
      );
      needAi.forEach((r, i) => {
        const s = out.get(i + 1);
        if (s) r.ai_summary = s;
      });
    } catch (err) {
      notices.push(err instanceof UpstreamError ? `AI 요약을 만들지 못했어요. (${err.message})` : "AI 요약을 만들지 못했어요.");
    }
  }

  await upsertNews(rows);
  await pruneNews(since);
  return notices;
}

export async function getKeywordNews(force: boolean): Promise<RadarNewsResponse> {
  const notices: string[] = [];
  let busy = false;
  const meta = await getMeta("news");
  const last = meta ? new Date(meta.updated_at).getTime() : 0;
  const age = Date.now() - last;
  if (age >= (force ? FORCE_COOLDOWN_MS : NEWS_COOLDOWN_MS)) {
    const locked = await tryLockMeta("news", LOCK_MS);
    if (!locked) {
      busy = true;
    } else {
      let ok = false;
      try {
        notices.push(...(await refresh()));
        ok = true;
      } catch (err) {
        console.error("[radar] 키워드 뉴스 갱신", err);
        notices.push("뉴스를 새로 모으지 못해 저장된 기사만 보여드려요.");
      } finally {
        // 실패해도 쿨다운을 적용해 외부 요청이 몰리지 않게 함
        await saveMeta("news", { ok, at: new Date().toISOString() }, { touch: true });
      }
    }
  }
  const after = await getMeta("news");
  const rows = await listNews(new Date(Date.now() - RETAIN_MS).toISOString());
  // 키워드마다 최신 20건까지 (rows 는 최신순)
  const perKeyword = new Map<string, number>();
  const shown = rows.filter((r) => {
    const n = perKeyword.get(r.keyword_tag) ?? 0;
    perKeyword.set(r.keyword_tag, n + 1);
    return n < PER_KEYWORD_SHOWN;
  });
  return {
    items: shown.map(toItem),
    synced_at: after && new Date(after.updated_at).getTime() > 0 ? new Date(after.updated_at).toISOString() : null,
    busy,
    notices,
    source: getSupabaseServer() ? "supabase" : "memory",
  };
}

/** 아침 배치용: 쿨다운과 상관없이 1번 갱신 (실패해도 던지지 않음) */
export async function syncKeywordNews(): Promise<string> {
  const locked = await tryLockMeta("news", LOCK_MS);
  if (!locked) return "다른 곳에서 키워드 뉴스를 모으는 중이라 건너뛰었어요.";
  try {
    const notices = await refresh();
    await saveMeta("news", { ok: true, at: new Date().toISOString() }, { touch: true });
    return notices.length ? `키워드 뉴스 갱신 (안내: ${notices.join(" / ")})` : "키워드 뉴스 갱신 완료";
  } catch (err) {
    await saveMeta("news", { ok: false, at: new Date().toISOString() }, { touch: true });
    return `키워드 뉴스 갱신 실패: ${err instanceof Error ? err.message : String(err)}`;
  }
}
