import "server-only";
import { getSupabaseServer } from "@/lib/supabase/server";
import { RepoError } from "@/lib/repo/errors";
import { kstDate, kstTime } from "@/lib/briefing/kst";

/**
 * [문의] 버튼: 사용자가 쓴 글을 관리자 메일로 보내고, Supabase feedback 테이블에도 보관합니다.
 * - 메일: Resend API (RESEND_API_KEY, 받는 주소 FEEDBACK_TO_EMAIL). 받는 주소는 공개 저장소에 남지 않도록 환경 변수로만 둡니다.
 * - 보관: feedback 테이블 (003_feedback.sql). 메일이 실패해도 글은 남습니다.
 */
export const FEEDBACK_MAX = 2000;
const TIMEOUT_MS = 10_000;

function env(name: string): string {
  const v = (process.env[name] ?? "").trim();
  return v && !v.includes("your-") ? v : "";
}

/** 같은 IP 가 10분에 5번까지만 (서버 메모리) */
const g = globalThis as unknown as { __feedbackHits?: Map<string, number[]> };
const hits = (g.__feedbackHits ??= new Map());
const WINDOW_MS = 10 * 60_000;
const PER_WINDOW = 5;

export function checkRate(ip: string): void {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t: number) => now - t < WINDOW_MS);
  if (list.length >= PER_WINDOW) {
    throw new RepoError("LIMIT_EXCEEDED", "문의를 짧은 시간에 여러 번 보냈어요. 10분 뒤에 다시 보내 주세요.", 429);
  }
  list.push(now);
  hits.set(ip, list);
}

async function sendMail(subject: string, text: string): Promise<boolean> {
  const key = env("RESEND_API_KEY");
  const to = env("FEEDBACK_TO_EMAIL");
  if (!key || !to) return false;
  const from = env("FEEDBACK_FROM_EMAIL") || "주식 도우미 <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: to.split(",").map((s) => s.trim()).filter(Boolean), subject, text }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error("[feedback] Resend 실패", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error("[feedback] Resend 연결 실패", err);
    return false;
  }
}

export interface FeedbackResult {
  emailed: boolean;
  saved: boolean;
}

export async function submitFeedback(input: {
  message: string;
  pinHash: string | null;
  userAgent: string | null;
  context: string | null;
}): Promise<FeedbackResult> {
  const message = input.message.replace(/\r\n/g, "\n").trim();
  if (message.length < 2) throw new RepoError("SERVER_ERROR", "내용을 조금만 더 적어 주세요.", 400);
  if (message.length > FEEDBACK_MAX) {
    throw new RepoError("SERVER_ERROR", `${FEEDBACK_MAX.toLocaleString("ko-KR")}자 안으로 줄여 주세요.`, 400);
  }

  const now = new Date();
  const firstLine = message.split("\n")[0].slice(0, 40);
  const subject = `[주식 도우미 문의] ${firstLine}${message.length > 40 ? "…" : ""}`;
  const text = [
    message,
    "",
    "──────────",
    `보낸 시각: ${kstDate(now)} ${kstTime(now)} (한국 시간)`,
    input.context ? `보던 화면: ${input.context}` : null,
    input.userAgent ? `기기: ${input.userAgent.slice(0, 200)}` : null,
  ]
    .filter((l): l is string => l !== null)
    .join("\n");

  const emailed = await sendMail(subject, text);

  let saved = false;
  const db = getSupabaseServer();
  if (db) {
    const { error } = await db.from("feedback").insert({
      message,
      pin_hash: input.pinHash,
      user_agent: input.userAgent?.slice(0, 300) ?? null,
      emailed,
    });
    if (error) console.error("[feedback] 저장 실패", error.message);
    else saved = true;
  }

  if (!emailed && !saved) {
    throw new RepoError(
      "UPSTREAM_UNAVAILABLE",
      "지금은 문의를 보낼 수 없어요. 잠시 뒤 다시 시도하거나 직접 연락해 주세요.",
      503,
    );
  }
  return { emailed, saved };
}
