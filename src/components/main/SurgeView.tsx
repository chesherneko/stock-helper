"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import type { SurgeItem, SurgeReason, SurgeReasonsResponse, SurgeResponse } from "@/types";
import { marketLabel, toStockItem } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { useStockResource } from "@/lib/client/useStockResource";
import { useAutoRetry } from "@/lib/client/useAutoRetry";
import { won } from "@/lib/format/money";
import { monthDay, hhmm } from "@/lib/format/date";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { LoadingBox } from "@/components/ui/Skeleton";
import { AutoRetryNote, EmptyBox, ErrorBox, HintLine, MiniTag, NoticeList, SourceTag } from "@/components/ui/Notice";

/**
 * [급등 장대양봉] 5번째 메인 탭.
 * 전 거래일 10% 이상 상승 + 장대양봉 종목 목록 → 이어서 AI 에게 모든 종목의 상승 이유를 한 번에 묻고(버튼 없이 자동),
 * 답은 각 종목 줄 바로 아래에 붙여 보여 줌.
 */

type Where = "ALL" | "watch" | "leading" | "heatmap";

/** 서버가 그날 결과를 그대로 주므로 브라우저도 1시간 동안은 다시 묻지 않음 */
const LIST_TTL_MS = 60 * 60_000;
const REASONS_TTL_MS = 60 * 60_000;

export function SurgeView() {
  const { watchlist, selectStock, selected } = useApp();
  const codes = useMemo(() => watchlist.map((w) => w.stock_code).sort(), [watchlist]);
  const key = `surge:${codes.join(",")}`;
  const { data, error, loading, retry } = useStockResource<SurgeResponse>(
    key,
    (_k, _force, signal) => api.getSurge(codes, signal),
    { kind: "surge", ttlMs: LIST_TTL_MS },
  );
  const watchSet = useMemo(() => new Set(codes), [codes]);
  const [where, setWhere] = useState<Where>("ALL");

  const items = useMemo(() => data?.items ?? [], [data]);
  const inWhere = (i: SurgeItem, w: Where) =>
    w === "ALL" ? true : w === "watch" ? watchSet.has(i.stock_code) : i.seen_in.includes(w);
  const chips = (
    [
      { id: "ALL", label: "전체" },
      { id: "watch", label: "내 관심종목" },
      { id: "leading", label: "돈 몰리는 곳" },
      { id: "heatmap", label: "시장 히트맵" },
    ] as const
  ).map((c) => ({ ...c, count: items.filter((i) => inWhere(i, c.id)).length }));
  const shown = items.filter((i) => inWhere(i, where));

  // 목록이 뜨면 바로 이어서 AI 이유 정리 (버튼 없이). 서버가 그날 처음 만든 정리를 하루 종일 그대로 돌려줌
  const hitCodes = useMemo(() => items.map((i) => i.stock_code).sort().join(","), [items]);
  const reasonsKey = hitCodes ? `${data?.base_date}:${hitCodes}|${codes.join(",")}` : "";
  const reasons = useStockResource<SurgeReasonsResponse>(
    reasonsKey,
    (_k, _force, signal) => api.getSurgeReasons(codes, signal),
    { kind: "surge-reasons", ttlMs: REASONS_TTL_MS },
  );
  const res = reasons.data;
  const autoRetry = useAutoRetry(!!res && !res.ok && !!res.retry, () => void reasons.refresh(), reasonsKey);
  const reasonByCode = useMemo(() => new Map((res?.reasons ?? []).map((r) => [r.stock_code, r])), [res]);
  const reasonsBusy = reasons.loading || reasons.refreshing;

  return (
    <section aria-label="급등 장대양봉" className="flex flex-col gap-3 px-2">
      <div className="flex flex-wrap items-center gap-2">
        <HintLine>
          {data?.base_date ? <b className="text-ink">{monthDay(data.base_date)}</b> : "전 거래일"}에 10% 넘게 오르면서
          장대양봉(몸통 5% 이상 + 거래량 평소 1.5배 이상)이 나온 종목이에요. 종목마다 아래에 AI가 정리한 오른 이유를 붙였어요.
        </HintLine>
        {data && (
          <span className="ml-auto text-sm text-muted tabular-nums">오늘 {hhmm(data.updated_at)}에 찾은 결과 · 하루 동안 그대로 써요</span>
        )}
      </div>
      {data?.coverage === "partial" && (
        <HintLine>
          지금은 장중(또는 장 마감 뒤)이라 오늘 거래가 많거나 많이 오른 종목과 관심종목 {data.scanned}개 중에서 찾았어요. 빠짐없이
          보려면 내일 장 시작(오전 9시) 전에 열어 보세요.
        </HintLine>
      )}
      {data && <NoticeList notices={data.notices} />}

      {loading && !data ? (
        <LoadingBox message="종목마다 일봉을 살펴보고 있어요… (조금 걸려요)" />
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : items.length === 0 ? (
        <EmptyBox>조건에 맞는 종목이 없어요. 10% 넘게 오른 종목은 있어도 장대양봉 조건까지 맞는 날은 많지 않아요.</EmptyBox>
      ) : (
        <>
          <ChipGroup<Where> layout="scroll" label="어디에 보이는 종목인지 고르기" items={chips} value={where} onChange={setWhere} />
          <AutoRetryNote state={autoRetry} busy={reasonsBusy} />
          {reasons.error && !res ? (
            <ErrorBox message={`오른 이유를 정리하지 못했어요. ${reasons.error}`} onRetry={reasons.refresh} />
          ) : (
            res?.notice && <NoticeList notices={[res.notice]} />
          )}
          {shown.length === 0 ? (
            <EmptyBox>이 구분에 해당하는 종목이 없어요.</EmptyBox>
          ) : (
            <ul className="overflow-hidden rounded-2xl border border-line">
              {shown.map((i, idx) => {
                const isSel = selected?.stock_code === i.stock_code;
                return (
                  <li key={i.stock_code} className={idx ? "border-t border-line" : ""}>
                    <button
                      type="button"
                      aria-current={isSel ? "true" : undefined}
                      onClick={() => selectStock(toStockItem(i))}
                      className={`flex min-h-16 w-full items-center gap-3 px-4 pt-2.5 pb-2 text-left transition-colors ${
                        isSel ? "bg-surface-2" : "hover:bg-surface-2/70"
                      }`}
                    >
                      <StockAvatar name={i.stock_name} sector={i.custom_sector} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[1.0625rem] font-semibold">{i.stock_name}</span>
                        <span className="block text-sm text-muted">
                          {marketLabel(i.market)} · 몸통 +{i.body_pct}% · 거래량 {i.volume_ratio}배
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {watchSet.has(i.stock_code) && <MiniTag>관심종목</MiniTag>}
                          {i.seen_in.includes("leading") && <MiniTag>돈 몰리는 곳</MiniTag>}
                          {i.seen_in.includes("heatmap") && <MiniTag>히트맵</MiniTag>}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm text-muted">{monthDay(i.date)}</span>
                        <ChangeRate rate={i.change_pct} className="text-base" />
                        <span className="block text-sm tabular-nums">{won(i.close)}</span>
                        {i.today_change_pct !== null && (
                          <span className="block text-sm text-muted">
                            오늘 <ChangeRate rate={i.today_change_pct} className="text-sm" />
                          </span>
                        )}
                      </span>
                    </button>
                    <ReasonBlock reason={reasonByCode.get(i.stock_code) ?? null} ai={!!res?.ai_generated} pending={reasonsBusy && !res} />
                  </li>
                );
              })}
            </ul>
          )}
          {res && res.reasons.length > 0 && (
            <p className="text-sm text-muted">
              오른 이유는 AI가 급등한 날 나온 주가 기사·공시 제목을 먼저 보고 정리했고, 자료에 없는 숫자는 지웠어요. 전망·추측
              기사로만 짐작한 이유에는 &lsquo;추정&rsquo;을 붙였어요. 예측이나 매매 추천이 아니에요.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** 종목 줄 바로 아래: 왜 올랐는지 한마디 + 한두 문장 + 근거 기사·공시 링크 */
function ReasonBlock({ reason, ai, pending }: { reason: SurgeReason | null; ai: boolean; pending: boolean }) {
  if (pending) {
    return (
      <div className="flex items-center gap-2 px-4 pb-3 pl-[4.25rem] text-sm text-muted">
        <Sparkles className="size-4 shrink-0 animate-pulse" aria-hidden />
        오른 이유를 정리하고 있어요…
      </div>
    );
  }
  if (!reason) return null;
  const unclear = reason.basis === "UNCLEAR";
  return (
    <div className="mx-4 mb-3 rounded-xl bg-surface-2 px-3 py-2.5">
      <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
        <Sparkles className="size-4 shrink-0 text-muted" aria-hidden />
        <span className={unclear ? "text-muted" : ""}>{reason.theme}</span>
        <SourceTag ai={ai && reason.ai_generated !== false} />
        {!unclear && reason.confidence === "LOW" && <MiniTag>추정</MiniTag>}
      </p>
      <p className={`mt-1 text-base leading-relaxed break-keep ${unclear ? "text-muted" : ""}`}>{reason.reason}</p>
      {reason.sources.length > 0 && (
        <ul className="mt-0.5 flex flex-col">
          {reason.sources.map((s) => (
            <li key={s.url}>
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center gap-1.5 text-sm text-muted hover:text-ink"
              >
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">
                  {s.press} · {s.title}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
