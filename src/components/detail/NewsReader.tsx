"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { ArticleBlock, NewsLink, NewsReadResponse } from "@/types";
import { api } from "@/lib/client/api";
import { formatKst } from "@/lib/client/useStockResource";
import { SkeletonLines } from "@/components/ui/PhaseNotice";

/** 본문 덩어리 종류별 모양: 소제목은 굵게, 사진·표 설명은 작고 흐리게, 인용은 왼쪽 선 */
function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case "h":
      return (
        <h4 className="mt-3 text-lg font-bold leading-snug tracking-tight">
          {block.text.replace(/^[◇◆■□▶▷●○▲△◈★☆]\s*/, "").replace(/^【(.*)】$/, "$1")}
        </h4>
      );
    case "caption":
      return (
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm leading-relaxed text-muted">
          <span className="mr-1 font-semibold">사진·자료</span>
          {block.text.replace(/^@\s*/, "")}
        </p>
      );
    case "quote":
      return <blockquote className="border-l-4 border-line pl-4 text-muted">{block.text}</blockquote>;
    default:
      return <p>{block.text}</p>;
  }
}

/**
 * 읽기 모드: 서버가 그 순간 원문에서 뽑은 본문을 패널 안에서 보여줍니다.
 * 본문은 저장하지 않고, 큰 글씨 모드(rem 단위)를 그대로 따릅니다.
 */
export function NewsReader({ news, onBack }: { news: NewsLink; onBack: () => void }) {
  const [data, setData] = useState<NewsReadResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    const ctrl = new AbortController();
    setData(null);
    setError(null);
    api
      .readNews(news.url, ctrl.signal)
      .then((r) => !ctrl.signal.aborted && setData(r))
      .catch((e: unknown) => !ctrl.signal.aborted && setError(e instanceof Error ? e.message : "본문을 불러오지 못했어요."));
    return () => ctrl.abort();
  }, [news.url]);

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
    <article ref={topRef} className="flex flex-col gap-4 scroll-mt-4">
      <button
        type="button"
        onClick={onBack}
        className="flex min-h-12 items-center gap-1.5 self-start rounded-xl bg-surface-2 px-4 font-semibold hover:bg-surface-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        이슈 요약으로 돌아가기
      </button>

      <header className="border-b border-line pb-4">
        <p className="mb-1 text-sm font-semibold text-muted">
          {press}
          {data?.ok && data.published_at ? ` · ${formatKst(data.published_at)}` : ` · ${formatKst(news.published_at)}`}
        </p>
        <h3 className="text-xl font-bold leading-snug tracking-tight">{(data?.ok && data.title) || news.title}</h3>
        {data?.ok && data.byline && <p className="mt-1 text-sm text-muted">{data.byline}</p>}
      </header>

      {!data && !error && (
        <div aria-busy="true">
          <p className="mb-3 text-[0.9375rem] text-muted">원문에서 본문을 가져오고 있어요…</p>
          <SkeletonLines rows={5} />
        </div>
      )}

      {(error || (data && !data.ok)) && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-5">
          <p className="text-base font-semibold">본문을 여기서 보여드리지 못했어요.</p>
          <p className="text-[0.9375rem] text-muted">{error ?? (data && !data.ok ? data.message : "")}</p>
          {originalButton}
        </div>
      )}

      {data?.ok && (
        <>
          <div className="flex flex-col gap-5 text-[1.0625rem] leading-[1.9] break-keep">
            {data.blocks.map((b, i) => <Block key={i} block={b} />)}
          </div>
          <footer className="mt-2 flex flex-col gap-3 border-t border-line pt-4">
            <p className="text-sm text-muted">
              출처: {press} · 본문은 원문에서 그때그때 가져와 보여드리며 따로 저장하지 않아요. 사진·표는 원문에서 확인하세요.
            </p>
            {originalButton}
          </footer>
        </>
      )}
    </article>
  );
}
