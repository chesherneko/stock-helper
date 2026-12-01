/**
 * 날짜·시각 표시 도우미 (서버·브라우저 공용, 모두 한국 시간 기준).
 * 날짜 계산(오늘 날짜, 장 운영 시간)은 @/lib/time/kst 를 쓰세요.
 */
import { kstTime } from "@/lib/time/kst";

/** ISO → "11월 28일 오후 5:47" */
export function formatKst(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** ISO → "12분 전" / "3시간 전" / "2일 전" */
export function timeAgo(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t) || t <= 0) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return "방금";
  if (min < 60) return `${min}분 전`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.round(h / 24)}일 전`;
}

/** ISO → "14:22" (비었거나 잘못된 값은 "") */
export function hhmm(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return kstTime(d);
}

/** "2026-11-27" → "11월 27일" */
export function monthDay(ymd: string): string {
  const m = ymd.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[1])}월 ${Number(m[2])}일` : ymd;
}

/** "2026-06-19" → "2026년 6월 19일" */
export function dateKo(iso: string | null | undefined): string {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : "—";
}

/** "2026-11-24" → "26.11.24" (좁은 목록용) */
export function dateShort(iso: string | null | undefined): string {
  const m = iso?.match(/^\d{2}(\d{2})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : "—";
}
