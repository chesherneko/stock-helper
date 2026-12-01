"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import type { SurgeItem, SurgeReasonsResponse, SurgeResponse } from "@/types";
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
import { RefreshButton } from "@/components/ui/RefreshButton";
import { LoadingBox } from "@/components/ui/Skeleton";
import { AutoRetryNote, EmptyBox, ErrorBox, HintLine, MiniTag, NoticeList, SourceTag } from "@/components/ui/Notice";

/**
 * [급등 장대양봉] 5번째 메인 탭.
 * 전 거래일 10% 이상 상승 + 장대양봉 종목 목록 → [AI에게 왜 올랐는지 묻기] 한 번으로 모든 종목의 이유를 테마별로 정리.
 */

type Where = "ALL" | "watch" | "leading" | "heatmap";

const LIST_TTL_MS = 10 * 60_000;

export function SurgeView() {
  const { watchlist, selectStock, selected } = useApp();
  const codes = useMemo(() => watchlist.map((w) => w.stock_code).sort(), [watchlist]);
  const key = `surge:${codes.join(",")}`;
  const { data, error, loading, refreshing, refresh, retry } = useStockResource<SurgeResponse>(
    key,
    (_k, force, signal) => api.getSurge(codes, force, signal),
    { kind: "surge", ttlMs: LIST_TTL_MS },
  );
  const watchSet = useMemo(() => new Set(codes), [codes]);
  const [where, setWhere] = useState<Where>("ALL");

  const items = data?.items ?? [];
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

  return (
    <section aria-label="급등 장대양봉" className="flex flex-col gap-3 px-2">
      <div className="flex flex-wrap items-center gap-2">
        <HintLine>
          {data?.base_date ? <b className="text-ink">{monthDay(data.base_date)}</b> : "전 거래일"}에 10% 넘게 오르면서
          장대양봉(몸통 5% 이상 + 거래량 평소 1.5배 이상)이 나온 종목이에요.
        </HintLine>
        <div className="ml-auto flex items-center gap-2">
          {data && <span className="text-sm text-muted tabular-nums">{hhmm(data.updated_at)} 기준</span>}
          <RefreshButton refreshing={refreshing} onRefresh={refresh} busyLabel="찾는 중" />
        </div>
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
                      className={`flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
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
                  </li>
                );
              })}
            </ul>
          )}
          <SurgeReasons codes={codes} count={items.length} baseDate={data?.base_date ?? null} />
        </>
      )}
    </section>
  );
}

/** 찾은 종목 전부를 한 번에 AI 에게 물어 테마별로 정리 (버튼을 눌렀을 때만) */
function SurgeReasons({ codes, count, baseDate }: { codes: string[]; count: number; baseDate: string | null }) {
  const [res, setRes] = useState<SurgeReasonsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      setRes(await api.getSurgeReasons(codes));
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI 정리를 불러오지 못했어요.");
    } finally {
      setLoading(false);
    }
  };
  const autoRetry = useAutoRetry(!!res && !res.ok && !!res.retry, () => void run(), `${baseDate}:${codes.join(",")}`);

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            왜 올랐을까?
            {res && res.groups.length > 0 && <SourceTag ai={res.ai_generated} />}
          </h3>
          <p className="text-[0.9375rem] text-muted break-keep">
            위 {count}개 종목의 최근 기사·공시 제목을 모아 AI에게 한 번에 물어보고, 같은 이유끼리 묶어 정리해 드려요.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading}
          className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 font-semibold text-on-primary hover:opacity-90 disabled:opacity-60"
        >
          <Sparkles className={`size-4 ${loading ? "animate-pulse" : ""}`} aria-hidden />
          {loading ? "기사 모으고 묻는 중…" : res ? "다시 묻기" : "AI에게 이유 묻기"}
        </button>
      </div>
      {loading && !res && <LoadingBox message="종목마다 기사·공시를 모아 AI에게 묻고 있어요… (30초쯤 걸려요)" />}
      <AutoRetryNote state={autoRetry} busy={loading} />
      {(error || res?.notice) && <NoticeList notices={[error ?? res?.notice ?? ""]} />}

      {res && res.overview.length > 0 && (
        <ul className="space-y-1.5 rounded-xl bg-surface-2 p-4 text-base leading-relaxed">
          {res.overview.map((l) => (
            <li key={l} className="break-keep">
              {l}
            </li>
          ))}
        </ul>
      )}

      {res?.groups.map((g) => (
        <div key={g.theme} className="flex flex-col gap-2">
          <h4 className="flex items-center gap-2 text-base font-bold">
            {g.theme}
            <span className="rounded-md bg-surface-3 px-1.5 text-sm tabular-nums text-muted">{g.reasons.length}</span>
          </h4>
          <ul className="flex flex-col gap-2">
            {g.reasons.map((r) => (
              <li key={r.stock_code} className="rounded-xl border border-line p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{r.stock_name}</span>
                  <ChangeRate rate={r.change_pct} className="text-sm" />
                </div>
                <p className={`mt-1 text-base leading-relaxed break-keep ${r.basis === "UNCLEAR" ? "text-muted" : ""}`}>{r.reason}</p>
                {r.sources.length > 0 && (
                  <ul className="mt-1.5 flex flex-col gap-0.5">
                    {r.sources.map((s) => (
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
              </li>
            ))}
          </ul>
        </div>
      ))}

      {res && res.groups.length > 0 && (
        <p className="text-sm text-muted">
          AI는 기사·공시 제목만 보고 정리했고, 제목에 없는 숫자는 지웠어요. 예측이나 매매 추천이 아니에요.
        </p>
      )}
    </section>
  );
}
