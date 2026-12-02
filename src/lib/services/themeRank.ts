import "server-only";
import type { ThemeRankDay, ThemeRankPayload, ThemeRankResponse } from "@/types";
import { THEME_MIN_CHANGE_PCT, guessTradeDate, isFinalTradeDate, rankThemes } from "@/lib/analysis/themeRank";
import { MarketDataError, fetchRisingAtLeast } from "@/lib/adapters/marketData";
import { fetchThemeMemberships } from "@/lib/adapters/naverThemes";
import { readCache, writeCache } from "@/lib/repo/cache";
import { RepoError } from "@/lib/repo/errors";
import {
  readDailyRankBefore,
  replaceThemeMemberships,
  saveDailyRank,
  themeMembershipsSyncedAt,
  themesForCodes,
} from "@/lib/repo/themes";
import { kstDate } from "@/lib/time/kst";
import { sectorMap } from "./marketSnapshot";

/**
 * [테마 순위]
 *  - 당일: 상승률 순위(5% 이상) × 테마 소속표 → 테마별 종목 수 순. heatmap_cache 의 "themes:today" 키에 2분 보관
 *  - 장 마감 뒤(15:40~) 또는 장 시작 전에 계산한 값은 그 거래일 순위로 theme_rank_daily 에 한 번만 저장
 *  - 전일: theme_rank_daily 에서 오늘보다 앞선 가장 최근 1줄을 읽기만 함 (외부 요청 0회)
 */

const TODAY_KEY = "themes:today";
const TODAY_TTL_MS = 2 * 60 * 1000;
const FORCE_MIN_INTERVAL_MS = 30 * 1000;

interface TodayCache {
  rank: ThemeRankPayload;
  notices: string[];
}

const g = globalThis as unknown as { __themeTodayInflight?: Promise<TodayCache> };

async function computeToday(): Promise<TodayCache> {
  const now = new Date();
  const rise = await fetchRisingAtLeast(THEME_MIN_CHANGE_PCT);
  const codes = rise.items.map((i) => i.stock_code);
  const [themesOf, sectors] = await Promise.all([themesForCodes(codes), sectorMap(codes)]);
  const result = rankThemes(
    rise.items.map((i) => ({ ...i, custom_sector: sectors.get(i.stock_code) })),
    themesOf,
  );
  const trade_date = rise.trade_date || guessTradeDate(now);
  const rank: ThemeRankPayload = {
    trade_date,
    min_change_pct: THEME_MIN_CHANGE_PCT,
    ...result,
    updated_at: now.toISOString(),
    final: isFinalTradeDate(trade_date, now),
  };
  const noThemes = result.rising_count > 0 && themesOf.size === 0;
  const notices = [...rise.notices, ...(noThemes ? ["테마 분류를 아직 받아 두지 못했어요. 아침 작업이 한 번 돌면 채워져요."] : [])];
  const body = { rank, notices };
  await writeCache("heatmap_cache", TODAY_KEY, body, TODAY_TTL_MS);
  // 장 마감 값은 그 거래일 순위로 확정 저장 (테마 분류가 비어 있던 결과는 저장하지 않음)
  if (rank.final && !noThemes) await saveDailyRank(rank);
  return body;
}

async function getToday(force: boolean): Promise<ThemeRankResponse> {
  const fresh = await readCache<TodayCache>("heatmap_cache", TODAY_KEY);
  if (fresh) {
    const age = Date.now() - new Date(fresh.updated_at).getTime();
    if (!force || age < FORCE_MIN_INTERVAL_MS) {
      return { day: "today", rank: fresh.payload.rank, stale: false, notices: fresh.payload.notices };
    }
  }
  try {
    g.__themeTodayInflight ??= computeToday().finally(() => {
      g.__themeTodayInflight = undefined;
    });
    const body = await g.__themeTodayInflight;
    return { day: "today", rank: body.rank, stale: false, notices: body.notices };
  } catch (err) {
    const reason = err instanceof MarketDataError ? err.message : "테마 순위를 정리하는 중 문제가 생겼어요.";
    if (!(err instanceof MarketDataError)) console.error("[themes] unexpected", err);
    const last = await readCache<TodayCache>("heatmap_cache", TODAY_KEY, { allowExpired: true });
    if (last) {
      return {
        day: "today",
        rank: last.payload.rank,
        stale: true,
        notices: [`${reason} 마지막으로 정리해 둔 순위를 보여드려요.`],
      };
    }
    throw new RepoError("UPSTREAM_UNAVAILABLE", `${reason} 잠시 후 새로고침해 주세요.`, 503);
  }
}

async function getPrev(): Promise<ThemeRankResponse> {
  const today = kstDate();
  const saved = await readDailyRankBefore(today);
  if (saved) return { day: "prev", rank: saved, stale: false, notices: [] };
  // 아직 저장된 게 없을 때: 장 시작 전·휴장일이면 지금 순위가 곧 지난 거래일 마감 값
  try {
    const now = await getToday(false);
    if (now.rank && now.rank.final && now.rank.trade_date < today) {
      return { day: "prev", rank: now.rank, stale: false, notices: [] };
    }
  } catch {
    // 아래 안내로
  }
  return {
    day: "prev",
    rank: null,
    stale: false,
    notices: ["아직 저장된 전일 결과가 없어요. 오늘 장이 끝난 뒤부터 하루씩 쌓여요."],
  };
}

export function parseDay(raw: string | null): ThemeRankDay {
  return raw === "prev" ? "prev" : "today";
}

export async function getThemeRank(day: ThemeRankDay, force: boolean): Promise<ThemeRankResponse> {
  return day === "prev" ? getPrev() : getToday(force);
}

/** 아침 예약이 두 번 돌아도 테마 소속표는 한 번만 받도록 (6시간 안에 받았으면 건너뜀) */
const THEME_SYNC_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** [아침 작업] 네이버 테마 소속표를 새로 받아 통째로 교체. 결과 한 줄 */
export async function syncStockThemes(force = false): Promise<string> {
  const last = force ? null : await themeMembershipsSyncedAt();
  if (last && Date.now() - new Date(last).getTime() < THEME_SYNC_MIN_INTERVAL_MS) {
    return `건너뜀 (${last.slice(0, 16)} UTC 에 이미 받음)`;
  }
  const { rows, themes, failed } = await fetchThemeMemberships();
  await replaceThemeMemberships(rows);
  const stocks = new Set(rows.map((r) => r.stock_code)).size;
  return `테마 ${themes}개 · 소속 ${rows.length}건 · 종목 ${stocks}개${failed ? ` (테마 ${failed}개 실패)` : ""}`;
}

/** [아침 작업] 장 시작 전에 지난 거래일 마감 순위를 계산해 비어 있으면 저장. 결과 한 줄 */
export async function ensurePrevThemeRank(): Promise<string> {
  const res = await getToday(true);
  const r = res.rank;
  if (!r) return "순위 없음";
  const top = r.themes.slice(0, 3).map((t) => `${t.theme_name} ${t.count}`).join(", ");
  return `${r.trade_date}${r.final ? " 마감" : " 장중"} · 5% 이상 ${r.rising_count}종목 · 테마 ${r.themes.length}개${top ? ` (${top})` : ""}`;
}
