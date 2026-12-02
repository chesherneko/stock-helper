/**
 * 한국 표준시(KST, Asia/Seoul) 날짜 계산.
 * GitHub Actions·Vercel 서버는 UTC 라서 new Date().toISOString().slice(0,10) 을 쓰면
 * 오전 9시 이전(KST)에는 하루 전 날짜가 나옵니다. 반드시 이 함수를 쓰세요.
 */
const KST_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** KST 기준 YYYY-MM-DD */
export function kstDate(at: Date = new Date()): string {
  return KST_DATE.format(at); // en-CA 는 YYYY-MM-DD 형식
}

/** KST 기준 YYYYMMDD (DART·네이버 요청용) */
export function kstYmd(at: Date = new Date()): string {
  return kstDate(at).replace(/-/g, "");
}

/** KST 기준 HH:MM */
export function kstTime(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(at);
}

// ─────────────────────────────────────────────────────────────
// [Phase 6] 장 운영 시간 판별 (KST, 평일 기준 · 공휴일은 구분하지 않음)
// ─────────────────────────────────────────────────────────────

/** MARKET_OPEN 평일 08:55~15:35 · PRE_MARKET 평일 08:00~08:54 · 그 외·주말 MARKET_CLOSED */
export type MarketStatus = "MARKET_OPEN" | "PRE_MARKET" | "MARKET_CLOSED";

const KST_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** KST 요일(0=일 … 6=토)과 자정부터 지난 분 */
export function kstClock(at: Date = new Date()): { weekday: number; minutes: number } {
  const parts = KST_PARTS.formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  const hour = Number(get("hour")) % 24;
  return { weekday, minutes: hour * 60 + Number(get("minute")) };
}

const OPEN_FROM = 8 * 60 + 55; // 08:55
const OPEN_UNTIL = 15 * 60 + 35; // 15:35 (이 분까지 포함)
const PRE_FROM = 8 * 60; // 08:00

export function kstMarketStatus(at: Date = new Date()): MarketStatus {
  const { weekday, minutes } = kstClock(at);
  if (weekday < 1 || weekday > 5) return "MARKET_CLOSED";
  if (minutes >= OPEN_FROM && minutes <= OPEN_UNTIL) return "MARKET_OPEN";
  if (minutes >= PRE_FROM && minutes < OPEN_FROM) return "PRE_MARKET";
  return "MARKET_CLOSED";
}

/** YYYYMMDD 에서 days 만큼 옮긴 날짜 (YYYYMMDD) */
export function shiftYmd(ymd: string, days: number): string {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + days));
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

/** 바로 앞 평일 YYYYMMDD (공휴일은 모르므로 필요하면 부르는 쪽이 하루 더 거슬러 감) */
export function prevWeekday(ymd: string): string {
  let d = shiftYmd(ymd, -1);
  for (;;) {
    const wd = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8))).getUTCDay();
    if (wd !== 0 && wd !== 6) return d;
    d = shiftYmd(d, -1);
  }
}
