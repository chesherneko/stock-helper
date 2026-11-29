/**
 * 외부 API 공통 오류 타입.
 * - kind "missing_key": 환경 변수 누락 (설정 안내 필요)
 * - kind "error": 일시 오류·한도 초과·응답 형식 오류 등
 * message 는 사용자에게 그대로 보여줄 수 있는 한국어 문장입니다.
 */
export class UpstreamError extends Error {
  constructor(
    public readonly source: "dart" | "google" | "gemini",
    public readonly kind: "missing_key" | "error",
    message: string,
    options?: { cause?: unknown; retryable?: boolean },
  ) {
    super(message, options);
    this.name = "UpstreamError";
    this.retryable = options?.retryable ?? false;
  }
  /** 잠시 뒤 다시 부르면 풀릴 가능성이 큰 오류 (503 과부하, 분당 한도, 시간 초과) */
  readonly retryable: boolean;
}

/** 화면에서 자동으로 다시 시도해도 되는 AI 오류인지 */
export function isRetryableAi(err: unknown): boolean {
  return err instanceof UpstreamError && err.source === "gemini" && err.retryable;
}

export const SOURCE_LABEL: Record<UpstreamError["source"], string> = {
  dart: "Open DART",
  google: "구글 뉴스",
  gemini: "Gemini AI",
};

/** 시간 제한이 있는 fetch. 네트워크 오류·시간 초과는 UpstreamError 로 바꿉니다. */
export async function fetchWithTimeout(
  source: UpstreamError["source"],
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000,
): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const timeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new UpstreamError(
      source,
      "error",
      timeout
        ? `${SOURCE_LABEL[source]} 응답이 늦어 이번에는 건너뛰었어요. 잠시 후 새로고침해 주세요.`
        : `${SOURCE_LABEL[source]}에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.`,
      { cause: err },
    );
  }
}

/** 오류를 화면용 한국어 안내 문장으로 변환 */
export function noticeOf(err: unknown, fallbackSource: UpstreamError["source"]): string {
  if (err instanceof UpstreamError) return err.message;
  console.error(`[${fallbackSource}] unexpected error`, err);
  return `${SOURCE_LABEL[fallbackSource]} 처리 중 문제가 생겨 일부 내용을 빼고 보여드려요.`;
}
