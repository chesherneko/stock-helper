/**
 * [공시·테마 레이더] Open DART 전용 속도 제한기 + 차단 방지 회로 차단기 (SPEC_RADAR 0장 1번).
 *
 * Open DART 는 짧은 시간에 요청이 몰리면 IP 를 24시간 막을 수 있어요.
 * 레이더·배치에서 부르는 모든 DART 요청은 반드시 이 파일의 dartLimitedJson / dartLimitedDocument 를 거칩니다.
 *  - 동시에 최대 concurrency 건 (레이더 2, 고성장주 배치 2)
 *  - 요청 "시작" 사이 최소 minIntervalMs (레이더 250ms → 초당 4회, 분당 240회 미만)
 *  - 응답 status "020"(요청 제한 초과) 또는 HTTP 429·403 이 오면 그 자리에서 회로를 끊고(trip)
 *    이후 요청은 보내지 않고 DartCircuitOpenError 로 바로 실패시킵니다. 호출 측은 지금까지 결과만 저장하고 멈춥니다.
 *
 * 서버 API Route 와 scripts/ 에서 함께 쓰므로 server-only 가 아닙니다.
 */
import { DART_BASE, DART_NO_DATA, type DartJson } from "./dartCommon";
import { UpstreamError, fetchWithTimeout } from "./upstream";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 요청 제한에 걸려 회로가 끊긴 상태 (더 보내면 IP 차단 위험) */
export class DartCircuitOpenError extends UpstreamError {
  constructor(public readonly reason: string) {
    super("dart", "error", "Open DART 요청 한도에 가까워 잠시 멈췄어요. 지금까지 확인한 공시만 보여드려요.");
    this.name = "DartCircuitOpenError";
  }
}

export interface DartRateLimiterOptions {
  /** 동시에 보낼 수 있는 요청 수 (최대 2 권장) */
  concurrency: number;
  /** 요청 시작 사이 최소 간격 (ms, 250 이상 권장) */
  minIntervalMs: number;
  /** 회로가 끊긴 뒤 이 인스턴스에서 다시 시도하기까지 (기본 30분) */
  cooldownMs?: number;
}

export class DartRateLimiter {
  readonly concurrency: number;
  readonly minIntervalMs: number;
  private readonly cooldownMs: number;
  private active = 0;
  private waiters: (() => void)[] = [];
  private nextStart = 0;
  private trippedUntil = 0;
  private tripReason = "";
  /** 지금까지 실제로 보낸 요청 수 (로그·테스트용) */
  sent = 0;

  constructor(opts: DartRateLimiterOptions) {
    // 실수로 더 빠르게 설정해도 SPEC 하한(동시성 2, 250ms)을 넘지 않게 고정
    this.concurrency = Math.max(1, Math.min(2, Math.floor(opts.concurrency)));
    this.minIntervalMs = Math.max(250, opts.minIntervalMs);
    this.cooldownMs = opts.cooldownMs ?? 30 * 60_000;
  }

  get tripped(): boolean {
    return Date.now() < this.trippedUntil;
  }

  /** 회로 끊기: 이후 run() 은 바로 DartCircuitOpenError */
  trip(reason: string): void {
    this.trippedUntil = Date.now() + this.cooldownMs;
    this.tripReason = reason;
    // 기다리던 요청도 모두 깨워서 실패하게 함
    const ws = this.waiters.splice(0);
    for (const w of ws) w();
  }

  private assertOpen(): void {
    if (this.tripped) throw new DartCircuitOpenError(this.tripReason);
  }

  private async acquire(): Promise<void> {
    this.assertOpen();
    while (this.active >= this.concurrency) {
      await new Promise<void>((r) => this.waiters.push(r));
      this.assertOpen();
    }
    this.active++;
    try {
      const now = Date.now();
      const wait = Math.max(0, this.nextStart - now);
      this.nextStart = Math.max(now, this.nextStart) + this.minIntervalMs;
      if (wait > 0) await sleep(wait);
      this.assertOpen();
    } catch (err) {
      this.release();
      throw err;
    }
  }

  private release(): void {
    this.active--;
    const w = this.waiters.shift();
    if (w) w();
  }

  /** 슬롯을 얻은 뒤 fn 실행 (요청 1건 = run 1번) */
  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    this.sent++;
    try {
      return await fn();
    } finally {
      this.release();
    }
  }
}

/** 레이더(API Route)용 공용 제한기: 동시성 2, 250ms. 서버 인스턴스 안에서 하나만 씁니다. */
const g = globalThis as unknown as { __dartRadarLimiter?: DartRateLimiter };
export function radarDartLimiter(): DartRateLimiter {
  return (g.__dartRadarLimiter ??= new DartRateLimiter({ concurrency: 2, minIntervalMs: 250 }));
}

/** HTTP 상태만 보고 차단 위험 신호인지 */
function isBlockSignal(status: number): boolean {
  return status === 429 || status === 403;
}

/** 다시 시도 설정 (배치 스크립트용. 레이더 화면은 기본값 0 = 바로 실패) */
export interface DartRetryOptions {
  /** 일시 오류일 때 추가로 시도할 횟수 */
  retries?: number;
  /** n번째 재시도 전 기다릴 시간 (ms). 기본: 10초 → 30초 → 60초 */
  delayMs?: (attempt: number) => number;
  /** 재시도 직전 알림 (로그용) */
  onRetry?: (attempt: number, err: UpstreamError) => void;
  /** 요청 1건 시간 제한 (ms, 기본 15초). DART 가 느린 날 배치에서 늘려 씀 */
  timeoutMs?: number;
}

const DEFAULT_RETRY_DELAYS = [10_000, 30_000, 60_000];

/** 응답 앞부분을 한 줄로 (로그용, 인증키는 들어가지 않음) */
function snippet(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 160) || "(빈 응답)";
}

/**
 * 제한기를 거쳐 DART JSON API 호출. status "000"·"013" 은 정상 반환,
 * "020"·HTTP 429/403 은 회로를 끊고 DartCircuitOpenError, 그 밖의 오류는 UpstreamError.
 * 연결 실패·시간 초과·HTTP 5xx·JSON 이 아닌 응답(점검 안내 HTML, 잘린 응답 등)은 retryable 로 표시되고,
 * retry.retries 만큼 간격을 두고 다시 시도합니다 (재시도도 제한기를 거침).
 */
export async function dartLimitedJson(
  limiter: DartRateLimiter,
  apiKey: string,
  path: string,
  params: Record<string, string>,
  retry: DartRetryOptions = {},
): Promise<DartJson> {
  const retries = Math.max(0, retry.retries ?? 0);
  for (let attempt = 0; ; attempt++) {
    try {
      return await dartJsonOnce(limiter, apiKey, path, params, retry.timeoutMs ?? 15_000);
    } catch (err) {
      if (!(err instanceof UpstreamError) || !err.retryable || err instanceof DartCircuitOpenError || attempt >= retries) throw err;
      retry.onRetry?.(attempt + 1, err);
      const delay = retry.delayMs?.(attempt + 1) ?? DEFAULT_RETRY_DELAYS[Math.min(attempt, DEFAULT_RETRY_DELAYS.length - 1)];
      await sleep(delay);
    }
  }
}

async function dartJsonOnce(
  limiter: DartRateLimiter,
  apiKey: string,
  path: string,
  params: Record<string, string>,
  timeoutMs: number,
): Promise<DartJson> {
  return limiter.run(async () => {
    const qs = new URLSearchParams({ crtfc_key: apiKey, ...params });
    let res: Response;
    try {
      res = await fetchWithTimeout("dart", `${DART_BASE}/${path}?${qs.toString()}`, {}, timeoutMs);
    } catch (err) {
      // 연결 실패·시간 초과는 잠시 뒤 풀릴 수 있음
      if (err instanceof UpstreamError) throw new UpstreamError("dart", "error", err.message, { cause: err.cause, retryable: true });
      throw err;
    }
    if (isBlockSignal(res.status)) {
      limiter.trip(`HTTP ${res.status}`);
      throw new DartCircuitOpenError(`HTTP ${res.status}`);
    }
    if (!res.ok) {
      throw new UpstreamError("dart", "error", `Open DART 서버 응답 오류(${res.status})예요.`, { retryable: res.status >= 500 });
    }
    let text = "";
    let json: DartJson;
    try {
      text = await res.text();
      json = JSON.parse(text) as DartJson;
    } catch (err) {
      // JSON 대신 XML 로 요청 제한(020)을 알려 오는 경우도 회로를 끊음
      if (/<status>\s*020\s*<\/status>/.test(text)) {
        limiter.trip("status 020");
        throw new DartCircuitOpenError("status 020");
      }
      throw new UpstreamError("dart", "error", "Open DART 응답을 읽지 못했어요.", {
        cause: new Error(`JSON 이 아닌 응답 (HTTP ${res.status}): ${snippet(text)}`, { cause: err }),
        retryable: true,
      });
    }
    const status = String(json.status ?? "");
    if (status === "000" || status === DART_NO_DATA) return { ...json, status };
    if (status === "020") {
      limiter.trip("status 020");
      throw new DartCircuitOpenError("status 020");
    }
    const kind = status === "010" || status === "011" || status === "901" ? "missing_key" : "error";
    // 800: 시스템 점검, 900: 정의되지 않은 오류 → 잠시 뒤 풀릴 수 있음
    throw new UpstreamError("dart", kind, `Open DART 오류(${status}): ${json.message ?? "알 수 없는 오류"}`, {
      retryable: status === "800" || status === "900",
    });
  });
}

/**
 * 공시 원문 ZIP(document.xml) 1건. 파일이 아직 없으면(status 014 등) null.
 * 차단 신호는 dartLimitedJson 과 같이 회로를 끊습니다.
 */
export async function dartLimitedDocument(
  limiter: DartRateLimiter,
  apiKey: string,
  rceptNo: string,
): Promise<Uint8Array | null> {
  return limiter.run(async () => {
    const qs = new URLSearchParams({ crtfc_key: apiKey, rcept_no: rceptNo });
    const res = await fetchWithTimeout("dart", `${DART_BASE}/document.xml?${qs.toString()}`, {}, 15_000);
    if (isBlockSignal(res.status)) {
      limiter.trip(`HTTP ${res.status}`);
      throw new DartCircuitOpenError(`HTTP ${res.status}`);
    }
    if (!res.ok) throw new UpstreamError("dart", "error", `Open DART 원문 응답 오류(${res.status})예요.`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf[0] === 0x50 && buf[1] === 0x4b) return buf; // ZIP
    const text = new TextDecoder("utf-8").decode(buf.subarray(0, 2000));
    const status = text.match(/<status>(\d+)<\/status>/)?.[1] ?? text.match(/"status"\s*:\s*"(\d+)"/)?.[1] ?? "";
    if (status === "020") {
      limiter.trip("status 020");
      throw new DartCircuitOpenError("status 020");
    }
    if (status === "014" || status === DART_NO_DATA) return null;
    throw new UpstreamError("dart", "error", `Open DART 원문을 받지 못했어요 (status ${status || "?"}).`);
  });
}

/** fetchSplittingOnError 옵션 */
export interface SplitFetchOptions {
  /** 이보다 작은 묶음은 더 쪼개지 않고 건너뜀 */
  minSize: number;
  /** 건너뛴 코드가 이 수를 넘으면 마지막 오류로 실패 (DART 자체가 멈춘 경우 오래 끌지 않게) */
  maxSkipped: number;
  /** 묶음을 반으로 쪼개기 직전 알림 (로그용) */
  onSplit?: (codes: string[], err: UpstreamError) => void;
  /** 끝내 못 받은 작은 묶음을 건너뛸 때 알림 (로그용) */
  onSkip?: (codes: string[], err: UpstreamError) => void;
}

/**
 * 여러 회사를 한 번에 묻는 DART API(fnlttMultiAcnt 등)용.
 * 묶음이 다시 시도해도 일시 오류(빈 응답·점검 HTML 등)로 실패하면 반으로 쪼개서 다시 묻고,
 * minSize 이하 묶음까지 실패하면 그 묶음만 건너뜁니다.
 * 요청 제한(DartCircuitOpenError)·인증키 오류처럼 다시 해도 안 되는 오류는 그대로 던집니다.
 * fetchChunk 의 두 번째 인자는 쪼갠 깊이(처음 묶음 0) — 깊을수록 재시도를 줄이는 데 씁니다.
 */
export async function fetchSplittingOnError<T>(
  codes: string[],
  fetchChunk: (codes: string[], depth: number) => Promise<T[]>,
  opts: SplitFetchOptions,
): Promise<{ rows: T[]; skipped: string[] }> {
  const rows: T[] = [];
  const skipped: string[] = [];
  const visit = async (part: string[], depth: number): Promise<void> => {
    try {
      rows.push(...(await fetchChunk(part, depth)));
    } catch (err) {
      if (!(err instanceof UpstreamError) || !err.retryable || err instanceof DartCircuitOpenError) throw err;
      if (part.length <= opts.minSize) {
        skipped.push(...part);
        opts.onSkip?.(part, err);
        if (skipped.length > opts.maxSkipped) throw err;
        return;
      }
      opts.onSplit?.(part, err);
      const mid = Math.ceil(part.length / 2);
      await visit(part.slice(0, mid), depth + 1);
      await visit(part.slice(mid), depth + 1);
    }
  };
  await visit(codes, 0);
  return { rows, skipped };
}
