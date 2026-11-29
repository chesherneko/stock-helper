import "server-only";
import { RepoError } from "@/lib/repo/errors";
import { assertPinHash } from "@/lib/repo/watchlist";

/**
 * [Phase 5] 가벼운 요청 제한 (서버 메모리, 슬라이딩 윈도).
 * Vercel 은 인스턴스가 여러 개일 수 있어 완벽하지는 않지만, 한 곳에서 몰아치는 남용(무료 한도 소진)을 막기에는 충분합니다.
 */
interface Bucket {
  hits: number[];
}

const g = globalThis as unknown as { __rateBuckets?: Map<string, Bucket> };
const buckets: Map<string, Bucket> = (g.__rateBuckets ??= new Map());
const MAX_KEYS = 5_000;

export interface RateRule {
  /** 버킷 이름 (라우트 구분용) */
  name: string;
  /** 창 안에서 허용 횟수 */
  limit: number;
  windowMs: number;
  /** 넘었을 때 화면에 보여 줄 문구 */
  message: string;
}

/** AI 요약·강제 새로고침: 같은 IP 가 10분에 30번까지 */
export const AI_RATE: Omit<RateRule, "name"> = {
  limit: 30,
  windowMs: 10 * 60_000,
  message: "AI 요청이 짧은 시간에 너무 많았어요. 10분쯤 뒤에 다시 시도해 주세요.",
};

/** 요청 보낸 쪽 IP (Vercel 은 x-forwarded-for 첫 값). 알 수 없으면 "local" */
export function clientIp(req: Request): string {
  const fwd = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  return fwd || (req.headers.get("x-real-ip") ?? "").trim() || "local";
}

/** 한도를 넘으면 429 RepoError. 넘지 않으면 이번 요청을 기록 */
export function checkRateLimit(key: string, rule: RateRule, now = Date.now()): void {
  const id = `${rule.name}:${key}`;
  const bucket = buckets.get(id) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < rule.windowMs);
  if (bucket.hits.length >= rule.limit) {
    buckets.set(id, bucket);
    throw new RepoError("LIMIT_EXCEEDED", rule.message, 429);
  }
  bucket.hits.push(now);
  buckets.set(id, bucket);
  if (buckets.size > MAX_KEYS) {
    // 오래된 키부터 정리 (Map 은 넣은 순서를 기억)
    for (const [k, b] of buckets) {
      if (buckets.size <= MAX_KEYS / 2) break;
      if (!b.hits.some((t) => now - t < rule.windowMs)) buckets.delete(k);
    }
  }
}

/**
 * Gemini 를 부르는 라우트 보호: 올바른 형식의 x-user-pin-hash 헤더 + IP·라우트별 요청 제한.
 * PIN 이 없거나 형식이 틀리면 401, 너무 잦으면 429.
 */
export function guardAiRequest(req: Request, routeName: string): string {
  const raw = (req.headers.get("x-user-pin-hash") ?? "").trim();
  if (!raw) {
    // 새 버전 배포 전에 열어 둔 화면(옛 코드)은 PIN 헤더를 보내지 않음 → 새로고침 안내
    throw new RepoError(
      "INVALID_PIN_HASH",
      "앱이 새 버전으로 바뀌었어요. 화면을 새로고침한 뒤 다시 눌러 주세요.",
      401,
    );
  }
  const pinHash = assertPinHash(raw);
  checkRateLimit(clientIp(req), { name: routeName, ...AI_RATE });
  return pinHash;
}
