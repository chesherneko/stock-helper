"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import type { ArticleBlock, NewsLink, NewsReadResponse, NewsSummaryResponse } from "@/types";
import { api } from "@/lib/client/api";
import { formatKst } from "@/lib/format/date";
import { LoadingBox } from "@/components/ui/Skeleton";
import { useAutoRetry } from "@/lib/client/useAutoRetry";
import { AutoRetryNote, MiniTag } from "@/components/ui/Notice";

/**
 * 본문 사진: 언론사 서버에서 바로 불러옴 (우리 서버는 저장·중계하지 않음).
 * 다른 사이트에서 띄우는 걸 막는 언론사가 많아 referrer 를 보내지 않고, 실패하면 자리를 숨김.
 */
function ArticleImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 외부 언론사 이미지, 최적화 서버를 거치지 않음
    <img
      src={src}
      alt={alt || "기사 사진"}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-auto w-full rounded-xl bg-surface-2 object-contain"
    />
  );
}

/** 본문 위 AI 요약 상자 */
function ArticleSummary({ summary }: { summary: NewsSummaryResponse | null }) {
  return (
    <section aria-label="기사 요약" className="rounded-2xl border border-line bg-surface-2 p-4">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-bold">
        <Sparkles className="size-4" aria-hidden />
        요약
        <MiniTag>AI</MiniTag>
      </p>
      {!summary && <LoadingBox message="기사를 요약하고 있어요…" rows={2} boxed={false} small />}
      {summary?.ok && (
        <ul className="space-y-1.5 text-base leading-relaxed">
          {summary.lines.map((l, i) => (
            <li key={i} className="flex gap-2 break-keep">
              <span aria-hidden className="text-muted">
                ·
              </span>
              <span>{l}</span>
            </li>
          ))}
        </ul>
      )}
      {summary && !summary.ok && <p className="text-sm text-muted">{summary.message}</p>}
    </section>
  );
}

/** 본문 덩어리 종류별 모양: 소제목은 굵게, 사진·표 설명은 작고 흐리게, 인용은 왼쪽 선 */
function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case "img":
      return <ArticleImage src={block.src} alt={block.alt} />;
    case "h":
      return (
        <h4 className="mt-3 text-lg font-bold leading-snug tracking-tight">
          {block.text.replace(/^[◇◆■□▶▷●○▲△◈★☆]\s*/, "").replace(/^【(.*)】$/, "$1")}
        </h4>
      );
    case "caption":
      return (
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm leading-relaxed text-muted">
          <span className="mr-1 font-semibold">사진·자료</span>{" "}
          {block.text.replace(/^@\s*/, "")}
        </p>
      );
    case "quote":
      return <blockquote className="border-l-4 border-line pl-4 text-muted">{block.text}</blockquote>;
    default:
      return <p>{block.text}</p>;
  }
}

/** 본문 보기에 필요한 기사 정보 (NewsLink·RadarNewsItem 모두 그대로 넘길 수 있음) */
export type NewsArticleRef = Pick<NewsLink, "title" | "press" | "published_at" | "url">;

/**
 * 기사 본문 (AI 요약 + 원문에서 그 순간 뽑은 본문 + 원문 링크).
 * 본문은 저장하지 않고, 큰 글씨 모드(rem 단위)를 그대로 따릅니다.
 * 화면에서는 직접 쓰지 말고 NewsReaderSheet 로 띄우세요.
 */
export function NewsReader({ news }: { news: NewsArticleRef }) {
  const [data, setData] = useState<NewsReadResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<NewsSummaryResponse | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setData(null);
    setError(null);
    api
      .readNews(news.url, ctrl.signal)
      .then((r) => !ctrl.signal.aborted && setData(r))
      .catch((e: unknown) => !ctrl.signal.aborted && setError(e instanceof Error ? e.message : "본문을 불러오지 못했어요."));
    return () => ctrl.abort();
  }, [news.url]);

  // 기사 요약은 본문과 따로, 동시에 요청 (요약이 늦어도 본문은 먼저 보임)
  const summaryCtrl = useRef<AbortController | null>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const loadSummary = useCallback(
    (keep: boolean) => {
      summaryCtrl.current?.abort();
      const ctrl = new AbortController();
      summaryCtrl.current = ctrl;
      if (!keep) setSummary(null);
      setSummaryBusy(true);
      api
        .summarizeNews(news.url, ctrl.signal)
        .then((r) => !ctrl.signal.aborted && setSummary(r))
        .catch(() => !ctrl.signal.aborted && setSummary({ ok: false, message: "AI 요약을 불러오지 못했어요." }))
        .finally(() => !ctrl.signal.aborted && setSummaryBusy(false));
    },
    [news.url],
  );
  useEffect(() => {
    loadSummary(false);
    return () => summaryCtrl.current?.abort();
  }, [loadSummary]);
  const summaryRetry = useAutoRetry(
    !!summary && !summary.ok && !!summary.retry,
    () => loadSummary(true),
    news.url,
  );

  const originalUrl = data?.url ?? news.url;
  const press = (data?.press || news.press) ?? "";

  const originalButton = (
    <a
      href={originalUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-on-primary hover:opacity-90"
    >
      원문에서 보기{press ? ` · ${press}` : ""}
      <ExternalLink className="size-4" aria-hidden />
      <span className="sr-only">(새 창)</span>
    </a>
  );

  return (
    <article className="flex flex-col gap-4">

      <header className="border-b border-line pb-4">
        <p className="mb-1 text-sm font-semibold text-muted">
          {press}
          {data?.ok && data.published_at ? ` · ${formatKst(data.published_at)}` : ` · ${formatKst(news.published_at)}`}
        </p>
        <h3 className="text-xl font-bold leading-snug tracking-tight">{(data?.ok && data.title) || news.title}</h3>
        {data?.ok && data.byline && <p className="mt-1 text-sm text-muted">{data.byline}</p>}
      </header>

      {!data && !error && <LoadingBox message="원문에서 본문을 가져오고 있어요…" boxed={false} />}

      {(error || (data && !data.ok)) && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-5">
          <p className="text-base font-semibold">본문을 여기서 보여드리지 못했어요.</p>
          <p className="text-[0.9375rem] text-muted">{error ?? (data && !data.ok ? data.message : "")}</p>
          {originalButton}
        </div>
      )}

      {data?.ok && (
        <>
          <ArticleSummary summary={summary} />
          <AutoRetryNote state={summaryRetry} busy={summaryBusy} />
          <div className="flex flex-col gap-5 text-[1.0625rem] leading-[1.9] break-keep">
            {data.blocks.map((b, i) => <Block key={i} block={b} />)}
          </div>
          <footer className="mt-2 flex flex-col gap-3 border-t border-line pt-4">
            <p className="text-sm text-muted">
              출처: {press} · 본문과 사진은 원문에서 그때그때 가져와 보여드리며 따로 저장하지 않아요. 일부 사진·표는 원문에서만 보일 수 있어요.
            </p>
            {originalButton}
          </footer>
        </>
      )}
    </article>
  );
}
