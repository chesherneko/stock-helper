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

/** KST 기준 HH:MM */
export function kstTime(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(at);
}
