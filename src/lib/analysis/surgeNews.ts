import type { NewsLink } from "@/types";
import { kstDate, kstTime } from "@/lib/time/kst";
import type { NewsCluster } from "./newsFilter";

/**
 * [급등 장대양봉] "왜 올랐나"에 쓸 기사 고르기 (AI 호출 전, 코드로만).
 *
 * 예전에는 "많이 보도된 순 → 최신순"으로 5건을 골라 제목만 넘겼더니,
 * 급등한 날 저녁에 나온 [전망]·"~초읽기?" 같은 추측 기사가 이유로 붙는 일이 있었어요.
 * 그래서 기사마다 아래 표시를 코드가 붙이고, 점수가 높은 기사부터 넘깁니다.
 *  - 주가 기사: 제목에 상한가·급등·특징주·순매수 같은 "주가가 움직인 이야기"가 있음 → 오른 이유가 직접 적혀 있을 가능성이 큼
 *  - 전망·추측: [전망]·[칼럼]·물음표·"가능성·관측·초읽기" 등 → 이유로 단정하지 않음
 *  - 다른 회사 중심: "○○ 이어 △△도"처럼 이 종목은 곁가지로만 나옴
 *  - 시점: 급등한 날 장 전·장중·장 마감 뒤, 그 전날까지, 다음 날 장 시작 전
 * 급등한 날 다음 날 장이 열린 뒤(09:00~)에 나온 기사는 그날 주가 이야기와 섞이므로 넘기지 않습니다.
 */

/** 주가가 움직였다는 제목 (오른 이유가 함께 적히는 경우가 많음) */
export const SURGE_MOVE_RE =
  /(특징주|상한가|上|급등|폭등|급반등|강세|껑충|치솟|훨훨|불기둥|신고가|52주\s*최고|주가\s*[+↑]|↑|[0-9.]+%\s*(상승|올라|↑)|순매수|수급\s*포착|매수세|오름세|상승세|뛰었|뛰어|올랐|들썩)/;

/** 전망·추측·의견 제목 (사실로 일어난 일이 아님) */
export const SURGE_SPECULATIVE_RE =
  /(\[(전망|칼럼|기자수첩|사설|시론|기고|오피니언|데스크|논단)\]|[?？]|가능성|초읽기|관측|설\s*(솔솔|나와|돌아)|루머|소문|풍문|할까|일까|될까|나설까)/;

export type SurgeNewsTiming = "before" | "pre" | "intraday" | "after" | "next";

export interface SurgeNewsTag {
  move: boolean;
  speculative: boolean;
  /** 제목의 주인공이 다른 회사 ("○○ 이어 △△도") */
  indirect: boolean;
  timing: SurgeNewsTiming;
}

const OPEN_MIN = 9 * 60;
const CLOSE_MIN = 15 * 60 + 30;

function kstMinutes(at: Date): number {
  const [h, m] = kstTime(at).split(":").map(Number);
  return (h % 24) * 60 + m;
}

/** 급등한 날 다음 평일 (공휴일은 구분하지 않음) */
function nextWeekday(ymd: string): string {
  let d = new Date(`${ymd}T12:00:00+09:00`);
  do d = new Date(d.getTime() + 86_400_000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return kstDate(d);
}

/** 급등한 날(surgeDate, KST YYYY-MM-DD) 기준 기사 시점. 다음 거래일 장이 열린 뒤면 null (쓰지 않음) */
export function surgeNewsTiming(publishedAt: string, surgeDate: string): SurgeNewsTiming | null {
  const at = new Date(publishedAt);
  if (Number.isNaN(at.getTime())) return null;
  const day = kstDate(at);
  const min = kstMinutes(at);
  if (day < surgeDate) return "before";
  if (day === surgeDate) return min < OPEN_MIN ? "pre" : min <= CLOSE_MIN ? "intraday" : "after";
  const next = nextWeekday(surgeDate);
  return day < next || (day === next && min < OPEN_MIN) ? "next" : null;
}

function compact(s: string): string {
  return s.replace(/\(주\)|㈜|주식회사/g, "").replace(/\s+/g, "").toLowerCase();
}

/** "미래에셋생명 이어 한화생명도"처럼 이 종목이 앞의 예로만 나오는 제목 */
export function isIndirectTitle(title: string, names: string[]): boolean {
  const t = compact(title);
  return names.some((n) => {
    const c = compact(n);
    return c.length > 0 && new RegExp(`${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(에|와|과)?(이어|에이어|처럼|따라|뒤이어)`).test(t);
  });
}

export function tagSurgeNews(title: string, publishedAt: string, names: string[], surgeDate: string): SurgeNewsTag | null {
  const timing = surgeNewsTiming(publishedAt, surgeDate);
  if (!timing) return null;
  const speculative = SURGE_SPECULATIVE_RE.test(title);
  return {
    // "상승 가능성?" 같은 추측 제목은 주가 기사로 보지 않음
    move: SURGE_MOVE_RE.test(title) && !speculative,
    speculative,
    indirect: isIndirectTitle(title, names),
    timing,
  };
}

const TIMING_SCORE: Record<SurgeNewsTiming, number> = { intraday: 4, after: 3, pre: 3, next: 2, before: 1 };

/** 높을수록 오른 이유가 적혀 있을 가능성이 큰 기사 */
export function surgeNewsScore(tag: SurgeNewsTag, reportedBy: number): number {
  let s = TIMING_SCORE[tag.timing] + Math.min(reportedBy, 4) - 1;
  if (tag.move) s += tag.timing === "before" ? 2 : 6;
  if (tag.speculative) s -= 6;
  if (tag.indirect) s -= 5;
  return s;
}

export interface PickedSurgeNews<T extends NewsLink> {
  news: T;
  tag: SurgeNewsTag;
  reported_by: number;
  score: number;
}

/**
 * 기준일 3일 전부터 다음 날 장 시작 전까지의 기사 묶음 중 점수 높은 순으로 limit 개.
 * 점수가 같으면 많이 보도된 순 → 최신순.
 */
export function pickSurgeNews<T extends NewsLink>(
  clusters: NewsCluster<T>[],
  names: string[],
  surgeDate: string,
  limit: number,
): PickedSurgeNews<T>[] {
  const since = new Date(new Date(`${surgeDate}T00:00:00+09:00`).getTime() - 3 * 86_400_000).toISOString();
  return clusters
    .filter((c) => c.lead.published_at >= since)
    .map((c) => {
      const tag = tagSurgeNews(c.lead.title, c.lead.published_at, names, surgeDate);
      return tag ? { news: c.lead, tag, reported_by: c.size, score: surgeNewsScore(tag, c.size) } : null;
    })
    .filter((p): p is PickedSurgeNews<T> => p !== null)
    .sort((a, b) => b.score - a.score || b.reported_by - a.reported_by || b.news.published_at.localeCompare(a.news.published_at))
    .slice(0, limit);
}

/** AI 에게 보여 줄 기사 앞머리 표시 (예: "당일 장중 14:46 · 주가 기사") */
export function surgeNewsLabel(tag: SurgeNewsTag, publishedAt: string): string {
  const at = new Date(publishedAt);
  const when =
    tag.timing === "before"
      ? `급등 전 ${kstDate(at).slice(5)}`
      : tag.timing === "pre"
        ? `당일 장 전 ${kstTime(at)}`
        : tag.timing === "intraday"
          ? `당일 장중 ${kstTime(at)}`
          : tag.timing === "after"
            ? `당일 장 마감 뒤 ${kstTime(at)}`
            : `다음 날 장 전 ${kstTime(at)}`;
  const kinds = [tag.move && "주가 기사", tag.speculative && "전망·추측", tag.indirect && "다른 회사 중심"].filter(Boolean);
  return kinds.length ? `${when} · ${kinds.join(" · ")}` : when;
}
