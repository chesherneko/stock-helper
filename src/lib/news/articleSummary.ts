import "server-only";
import type { NewsSummaryResponse } from "@/types";
import { summarizeArticle } from "@/lib/adapters/gemini";
import { UpstreamError, isRetryableAi } from "@/lib/adapters/upstream";

/**
 * 읽기 모드 기사 요약: 사용자가 기사를 열었을 때만, 그 순간 가져온 본문을 Gemini 에 보내 2~4줄로 요약합니다.
 * 본문은 저장하지 않고, 같은 기사를 다시 열 때 Gemini 를 또 부르지 않도록 "요약 문장"만 메모리에 6시간 기억합니다.
 */

const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 300;
const memo = new Map<string, { lines: string[]; expires: number }>();

function remember(url: string, lines: string[]) {
  if (memo.size >= MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  memo.set(url, { lines, expires: Date.now() + TTL_MS });
}

export async function summarizeNewsArticle(url: string): Promise<NewsSummaryResponse> {
  const hit = memo.get(url);
  if (hit && hit.expires > Date.now()) return { ok: true, lines: hit.lines };

  let article: Awaited<ReturnType<typeof import("./reader").readArticle>>;
  try {
    // 본문 추출기(jsdom)는 필요할 때만 불러옴 (불러오기 실패가 요약 API 전체를 500 으로 만들지 않게)
    const { readArticle } = await import("./reader");
    article = await readArticle(url);
  } catch (err) {
    console.error("[news/summary] 본문 추출 실패", err);
    return { ok: false, message: "본문을 가져오지 못해 요약할 수 없어요." };
  }
  if (!article.ok) return { ok: false, message: "본문을 가져오지 못해 요약할 수 없어요." };

  const text = article.blocks
    .map((b) => (b.type === "p" || b.type === "quote" || b.type === "h" ? b.text : ""))
    .filter(Boolean)
    .join("\n");
  try {
    const lines = await summarizeArticle({ title: article.title, press: article.press, text });
    remember(url, lines);
    if (article.url !== url) remember(article.url, lines);
    return { ok: true, lines };
  } catch (err) {
    if (err instanceof UpstreamError) {
      return {
        ok: false,
        message:
          err.kind === "missing_key"
            ? "Gemini 키가 없어 기사 요약을 만들 수 없어요."
            : "AI 요약을 지금 만들지 못했어요. 잠시 뒤 다시 열어 주세요.",
        retry: isRetryableAi(err),
      };
    }
    console.error("[article-summary] unexpected", err);
    return { ok: false, message: "AI 요약을 만드는 중 문제가 생겼어요." };
  }
}
