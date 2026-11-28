import "server-only";
import { geminiApiKeys } from "./env";

/**
 * Gemini 키 돌려쓰기.
 * - 늘 1번 키(GEMINI_API_KEY)부터 쓴다.
 * - 어떤 키가 그 모델의 "하루 한도"를 다 쓰면, 다음 초기화 시각(미국 태평양 자정 = 한국 오후 4~5시)까지
 *   그 키를 쉬게 하고 다음 키로 넘어간다. 초기화 시각이 지나면 자동으로 다시 1번 키부터.
 * - "분당 한도"에 걸리면 그 키만 1분 쉬게 한다.
 * 한도는 모델마다 따로라서 (키, 모델) 짝으로 기억한다. 서버가 다시 켜지면 기억은 지워지고,
 * 그때는 1번 키로 한 번 부딪혀 본 뒤 다시 넘어간다.
 */

type Store = { restUntil: Map<string, number> };
const g = globalThis as unknown as { __geminiKeys?: Store };
const store: Store = (g.__geminiKeys ??= { restUntil: new Map() });

const slot = (index: number, model: string) => `${index}:${model}`;

export type PickedKey = { key: string; index: number; total: number };

/** 지금 이 모델에 쓸 수 있는 첫 번째 키. 다 쉬는 중이면 null, 키가 하나도 없으면 total 0 */
export function pickGeminiKey(model: string, now = Date.now()): PickedKey | { key: null; total: number } {
  const keys = geminiApiKeys();
  for (let i = 0; i < keys.length; i++) {
    const until = store.restUntil.get(slot(i, model));
    if (until === undefined || until <= now) {
      if (until !== undefined) store.restUntil.delete(slot(i, model));
      return { key: keys[i], index: i, total: keys.length };
    }
  }
  return { key: null, total: keys.length };
}

/** 이 키를 이 모델에 대해 until 까지 쉬게 한다 */
export function restGeminiKey(index: number, model: string, until: number): void {
  store.restUntil.set(slot(index, model), until);
}

/** 모든 키가 쉬는 중일 때, 가장 먼저 풀리는 시각 */
export function earliestGeminiKeyReturn(model: string): number | null {
  const times = geminiApiKeys()
    .map((_, i) => store.restUntil.get(slot(i, model)))
    .filter((t): t is number => t !== undefined);
  return times.length ? Math.min(...times) : null;
}

/** 429 응답 본문이 "하루 한도" 소진인지 (분당 한도와 구분) */
export function isDailyQuota(body: string): boolean {
  return /PerDay|per[ _-]?day|daily/i.test(body);
}

/**
 * 다음 Gemini 하루 한도 초기화 시각 = 미국 태평양 시간(LA) 자정.
 * 서머타임에 따라 한국 시간으로 오후 4시 또는 5시.
 */
export function nextPacificMidnight(now = Date.now()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(now));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  // LA 현지 "벽시계" 시각을 UTC 로 읽은 값과 실제 시각의 차이 = LA 의 UTC 오프셋
  const wallAsUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  const offset = wallAsUtc - Math.floor(now / 1000) * 1000;
  const nextWallMidnight = Date.UTC(n("year"), n("month") - 1, n("day") + 1, 0, 0, 0);
  // 자정 근처에서 서머타임이 바뀌는 날은 없어서(LA 는 새벽 2시 전환) 같은 오프셋을 써도 된다
  return nextWallMidnight - offset;
}

/** 한국 시간으로 "오후 4시" 같은 짧은 표기 */
export function kstHourLabel(ms: number): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", hourCycle: "h23", hour: "2-digit" }).format(new Date(ms)));
  return h === 0 ? "자정" : h < 12 ? `오전 ${h}시` : h === 12 ? "낮 12시" : `오후 ${h - 12}시`;
}
