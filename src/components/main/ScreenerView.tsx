"use client";

import { useCallback, useState } from "react";
import { ChevronDown, ShieldAlert } from "lucide-react";
import type { MarketLight, ScreenerPick, ScreenerResponse, ThemeFlowItem, ThemeStage } from "@/types";
import { MARKET_LIGHT_LABEL, THEME_STAGE_LABEL, marketLabel, toStockItem } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { useStockResource } from "@/lib/client/useStockResource";
import { krw, won } from "@/lib/format/money";
import { round1 as r1 } from "@/lib/math";
import { dateShort, monthDay } from "@/lib/format/date";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { LoadingBox } from "@/components/ui/Skeleton";
import { AiMark, EmptyBox, ErrorBox, HintLine, MiniTag, NoticeList } from "@/components/ui/Notice";
import { NewsReaderSheet } from "@/components/news/NewsReaderSheet";
import type { NewsArticleRef } from "@/components/news/NewsReader";

/**
 * [오늘의 후보] 종목 감별기 탭.
 * 평일 저녁 배치가 저장한 결과만 보여 줍니다 (외부 요청 0회). 추천이 아니라 1차 감별 결과라는 점을 늘 위에 둡니다.
 */

const TTL_MS = 10 * 60_000;
const FEW_PICKS = 3;

const LIGHT_DOT: Record<MarketLight, string> = {
  GREEN: "bg-emerald-500",
  YELLOW: "bg-amber-400",
  RED: "bg-red-500",
};

const STAGE_TONE: Record<ThemeStage, BadgeTone> = {
  INFLOW: "good",
  SPREAD: "info",
  FATIGUE: "neutral",
  EXIT: "danger",
  NONE: "info",
  WARMUP: "info",
};

export function ScreenerView() {
  const { data, error, loading, refreshing, refresh, retry } = useStockResource<ScreenerResponse>(
    "latest",
    (_k, _force, signal) => api.getScreener(signal),
    { kind: "screener", ttlMs: TTL_MS },
  );
  const [reading, setReading] = useState<NewsArticleRef | null>(null);
  const closeReader = useCallback(() => setReading(null), []);
  const run = data?.run ?? null;

  return (
    <section aria-label="오늘의 후보" className="flex flex-col gap-3 px-2">
      <div className="flex flex-wrap items-center gap-2">
        {run && <span className="text-base font-semibold tabular-nums">{monthDay(run.trade_date)} 장 마감 기준</span>}
        <div className="ml-auto">
          <RefreshButton refreshing={refreshing} onRefresh={refresh} />
        </div>
      </div>
      <p className="flex gap-2 rounded-2xl border border-line p-4 text-[0.9375rem] leading-relaxed break-keep">
        <ShieldAlert className="mt-[0.2rem] size-5 shrink-0 text-muted" aria-hidden />
        <span>
          <b>추천이 아니라 1차 감별 결과예요.</b> 실적·거래량·테마 흐름으로 위험한 종목을 먼저 걸러 내고 남은 후보예요. 카드마다
          있는 <b>주의할 점</b>을 꼭 보고 들어갈지 빠질지 판단하세요.
        </span>
      </p>
      {data && <NoticeList notices={[...data.notices, ...(run?.notices ?? [])]} />}

      {loading && !data ? (
        <LoadingBox message="감별 결과를 불러오고 있어요…" />
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : !run ? null : (
        <>
          <MarketLightBox run={run} />
          <ThemeFlowBox items={run.theme_flow} summary={run.flow_summary} emerging={run.emerging_keywords} historyDays={run.theme_history_days} />

          <h3 className="mt-2 text-lg font-bold">
            감별기가 남긴 후보 <span className="tabular-nums">{run.picks.length}</span>개
            <span className="ml-2 text-sm font-normal text-muted">(오늘 최대 {run.max_picks}개)</span>
          </h3>
          {run.picks.length === 0 ? (
            <EmptyBox>오늘은 조건을 모두 통과한 종목이 없어요. 개수를 억지로 채우지 않았어요. 쉬어 가는 것도 방법이에요.</EmptyBox>
          ) : (
            <>
              {run.picks.length < FEW_PICKS && (
                <HintLine>오늘은 조건에 맞는 종목이 적어요. 억지로 채우지 않고 통과한 종목만 보여 드려요.</HintLine>
              )}
              <ol className="flex flex-col gap-3">
                {run.picks.map((p) => (
                  <PickCard key={p.stock_code} pick={p} aiRun={run.ai_generated} onRead={setReading} />
                ))}
              </ol>
            </>
          )}
          <HintLine>
            걸러 낸 과정: 전체 {run.funnel.universe.toLocaleString("ko-KR")}종목 → 지뢰 제거 {run.funnel.after_cut} → 1차 점수{" "}
            {run.funnel.stage1} → 차트 {run.funnel.stage2} → 공시·실적 {run.funnel.stage3} → 후보 {run.funnel.picked}
          </HintLine>
        </>
      )}
      {data && error && <p className="text-sm text-muted">새로고침 실패: {error}</p>}
      <NewsReaderSheet news={reading} onClose={closeReader} />
    </section>
  );
}

function MarketLightBox({ run }: { run: NonNullable<ScreenerResponse["run"]> }) {
  const [open, setOpen] = useState(false);
  const m = run.market;
  return (
    <div className="rounded-2xl border border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
      >
        <span aria-hidden className={`size-5 shrink-0 rounded-full ${LIGHT_DOT[m.light]}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">시장 신호등</span>
          <span className="block text-[1.0625rem] font-bold">{MARKET_LIGHT_LABEL[m.light]}</span>
        </span>
        <ChevronDown className={`size-5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <ul className="space-y-1 border-t border-line px-4 py-3 text-[0.9375rem] leading-relaxed text-muted">
          {m.reasons.map((r) => (
            <li key={r}>· {r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ThemeFlowBox({
  items,
  summary,
  emerging,
  historyDays,
}: {
  items: ThemeFlowItem[];
  summary: string | null;
  emerging: string[];
  historyDays: number;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, 5);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line p-4">
      <h3 className="text-lg font-bold">최근 테마 흐름</h3>
      {summary && (
        <p className="text-base leading-relaxed break-keep">
          {summary}
          <AiMark />
        </p>
      )}
      {emerging.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
          기사에 새로 보이는 재료:
          {emerging.map((k) => (
            <MiniTag key={k}>{k}</MiniTag>
          ))}
        </p>
      )}
      {historyDays < 5 && <HintLine>기록이 {historyDays}거래일치라 테마 단계는 5거래일부터 판정해요.</HintLine>}
      {items.length === 0 ? (
        <EmptyBox>아직 테마 기록이 없어요.</EmptyBox>
      ) : (
        <ul className="overflow-hidden rounded-xl bg-surface-2">
          {shown.map((t, i) => (
            <li key={t.theme_no} className={`flex min-h-14 items-center gap-3 px-3 py-2 ${i ? "border-t border-line" : ""}`}>
              <span className="w-6 shrink-0 text-center font-bold text-muted tabular-nums">{t.rank ?? "–"}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold">{t.theme_name}</span>
                <span className="block text-sm text-muted">
                  오른 종목 {Math.round(t.rise_ratio * 100)}% · 중간값 <ChangeRate rate={t.median_change_pct} className="text-sm" />
                  {t.streak_days > 0 && ` · 상위권 ${t.streak_days}일째`}
                </span>
              </span>
              <Badge tone={STAGE_TONE[t.stage]}>{THEME_STAGE_LABEL[t.stage]}</Badge>
            </li>
          ))}
        </ul>
      )}
      {items.length > 5 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="min-h-12 rounded-xl bg-surface-2 px-4 text-base font-semibold transition-colors hover:bg-surface-3"
        >
          {open ? "접기" : `더 보기 (${items.length - 5}개 테마 더)`}
        </button>
      )}
    </div>
  );
}

function PickCard({ pick: p, aiRun, onRead }: { pick: ScreenerPick; aiRun: boolean; onRead: (n: NewsArticleRef) => void }) {
  const { selectStock, selected } = useApp();
  const [showFacts, setShowFacts] = useState(false);
  const isSel = selected?.stock_code === p.stock_code;
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <button
        type="button"
        aria-current={isSel ? "true" : undefined}
        onClick={() => selectStock(toStockItem(p))}
        className="-m-2 flex min-h-14 items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-surface-2"
      >
        <StockAvatar name={p.stock_name} sector={p.custom_sector} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[1.125rem] font-bold">{p.stock_name}</span>
          <span className="block text-sm text-muted">
            {marketLabel(p.market)} · 거래대금 {krw(p.trading_value)} · 시총 {krw(p.market_cap)}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-base font-semibold tabular-nums">{won(p.close)}</span>
          <ChangeRate rate={p.change_pct} className="text-sm" />
        </span>
      </button>

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="info">감별 {Math.round(p.score)}점</Badge>
        {p.slot === "LAGGARD" && <Badge tone="good">실적 받치는 후발주</Badge>}
        {p.theme && (
          <Badge tone={STAGE_TONE[p.theme.stage]}>
            {p.theme.theme_name} · {THEME_STAGE_LABEL[p.theme.stage]}
          </Badge>
        )}
      </div>

      {p.reason && (
        <p className="text-base leading-relaxed break-keep">
          {p.reason}
          <AiMark />
        </p>
      )}

      <div className="rounded-xl border border-up/50 bg-red-50/60 p-3 dark:bg-red-500/10">
        <p className="mb-1 text-[0.9375rem] font-bold">
          주의할 점{p.cautions_ai ? <AiMark /> : <MiniTag className="ml-1.5 align-middle text-muted">기본 정리</MiniTag>}
        </p>
        <ul className="space-y-1 text-[0.9375rem] leading-relaxed break-keep">
          {p.cautions.map((c) => (
            <li key={c}>· {c}</li>
          ))}
        </ul>
        {!aiRun && <p className="mt-1 text-sm text-muted">AI 설명 없이 코드가 계산한 근거로만 적었어요.</p>}
      </div>

      <button
        type="button"
        aria-expanded={showFacts}
        onClick={() => setShowFacts((v) => !v)}
        className="flex min-h-12 items-center justify-between rounded-xl bg-surface-2 px-4 text-[0.9375rem] font-semibold"
      >
        근거 숫자 보기
        <ChevronDown className={`size-5 text-muted transition-transform ${showFacts ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {showFacts && (
        <ul className="space-y-1 px-1 text-[0.9375rem] leading-relaxed text-muted">
          {p.facts.map((f) => (
            <li key={f}>· {f}</li>
          ))}
          <li>
            · 점수 내역: 거래 {r1(p.score_parts.trading_value + p.score_parts.turnover + p.score_parts.change_band)}/25, 테마{" "}
            {r1(p.score_parts.theme)}/20, 실적 {r1(p.score_parts.annual_growth + p.score_parts.quarter_growth)}/20, 차트{" "}
            {r1(p.score_parts.volume + p.score_parts.disparity + p.score_parts.shadow + p.score_parts.alignment)}/35
          </li>
        </ul>
      )}

      {p.news.length > 0 && (
        <div>
          <p className="mb-1 text-sm font-semibold text-muted">회사 소식</p>
          <ul className="overflow-hidden rounded-xl bg-surface-2">
            {p.news.map((n, i) => (
              <li key={n.url} className={i ? "border-t border-line" : ""}>
                <button
                  type="button"
                  onClick={() => onRead(n)}
                  className="flex min-h-12 w-full flex-col justify-center px-3 py-2 text-left transition-colors hover:bg-surface-3/70"
                >
                  <span className="text-[0.9375rem] leading-snug">{n.title}</span>
                  <span className="text-sm text-muted">
                    {n.press} · {dateShort(n.published_at)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}
