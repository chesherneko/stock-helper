import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/health/keys — 환경 변수가 제대로 들어갔는지 확인 (관리자 전용, 키 값·앞부분·길이는 절대 내보내지 않음).
 * Gemini 키는 들어 있는지와 모델 목록 조회(생성 한도를 쓰지 않는 요청)로 실제로 통하는지만 보여 줍니다.
 * 남용을 막으려고 결과를 1분 동안 재사용합니다.
 *
 * [Phase 5] 잠금:
 *  - 헤더 x-admin-secret 이 환경 변수 ADMIN_HEALTH_SECRET 과 같을 때만 응답
 *  - 개발 서버(npm run dev)에서 localhost 로 연 경우는 헤더 없이도 허용
 *  - 그 밖에는(ADMIN_HEALTH_SECRET 미설정 포함) 404 — 이런 주소가 있다는 것도 드러내지 않음
 */
const CACHE_MS = 60_000;
const g = globalThis as unknown as { __keyHealth?: { at: number; body: unknown } };

function raw(name: string): string {
  return (process.env[name] ?? "").trim();
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isLocalDev(req: Request): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

function allowed(req: Request): boolean {
  if (isLocalDev(req)) return true;
  const secret = raw("ADMIN_HEALTH_SECRET");
  if (secret.length < 8) return false;
  return sameSecret((req.headers.get("x-admin-secret") ?? "").trim(), secret);
}

const notFound = () =>
  NextResponse.json({ error: "페이지를 찾을 수 없어요.", code: "SERVER_ERROR" }, { status: 404, headers: { "Cache-Control": "no-store" } });

async function checkGemini(key: string): Promise<string> {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
      headers: { "x-goog-api-key": key },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) return "✅ 정상 (Google이 키를 받아들였어요)";
    const body = await res.text().catch(() => "");
    if (res.status === 401 || (res.status === 400 && /API_KEY_INVALID|not valid/i.test(body))) return "❌ 잘못된 키 (값을 다시 복사해 넣어 주세요)";
    if (res.status === 403) return "❌ 권한 없음 (Generative Language API 사용 설정 또는 키 제한 확인)";
    if (res.status === 429) return "⚠️ 키는 맞지만 지금 한도에 걸려 있어요";
    return `⚠️ 확인 실패 (응답 ${res.status})`;
  } catch {
    return "⚠️ 확인 실패 (Google 연결 시간 초과)";
  }
}

export async function GET(req: Request) {
  if (!allowed(req)) return notFound();
  const hit = g.__keyHealth;
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return NextResponse.json(hit.body, { headers: { "Cache-Control": "no-store" } });
  }

  const names = ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3", "GEMINI_API_KEY_4", "GEMINI_API_KEY_5"];
  const seen = new Set<string>();
  const gemini = await Promise.all(
    names.map(async (name) => {
      const v = raw(name);
      if (!v) return { 이름: name, 상태: "비어 있음" };
      const dup = seen.has(v);
      seen.add(v);
      return {
        이름: name,
        상태: dup ? "⚠️ 위의 다른 키와 같은 값이에요" : await checkGemini(v),
      };
    }),
  );
  const set = (name: string) => (raw(name) ? "들어 있음" : "비어 있음");
  const body = {
    안내: "키 값은 보여주지 않아요 (들어 있는지와 Google 확인 결과만). Vercel에서 값을 바꿨다면 Redeploy 후에 다시 열어 주세요. (1분마다 새로 확인)",
    gemini_키_개수: gemini.filter((k) => k.상태 !== "비어 있음").length,
    gemini: gemini.filter((k, i) => i < 2 || k.상태 !== "비어 있음"),
    기타: {
      NEXT_PUBLIC_SUPABASE_URL: set("NEXT_PUBLIC_SUPABASE_URL"),
      SUPABASE_SERVICE_ROLE_KEY: set("SUPABASE_SERVICE_ROLE_KEY"),
      OPENDART_API_KEY: set("OPENDART_API_KEY"),
      RESEND_API_KEY: set("RESEND_API_KEY"),
      FEEDBACK_TO_EMAIL: set("FEEDBACK_TO_EMAIL"),
    },
    확인_시각: new Date().toISOString(),
  };
  g.__keyHealth = { at: Date.now(), body };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
