"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronsDown, ExternalLink } from "lucide-react";
import type { RadarDartItem, RadarDay, RadarTag, StockQuote } from "@/types";
import { RADAR_TAGS, RADAR_TAG_LABEL } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { useQuotes } from "@/lib/client/useQuotes";
import { Badge } from "@/components/ui/Badge";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { Segmented } from "@/components/ui/Segmented";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList } from "@/components/detail/DetailCommon";
import { EmptyBox, HintLine, ImpactBadge, ScrollChips, SyncBar, hhmm, monthDay, useRadarData } from "./radarCommon";

type TagFilter = RadarTag | "ALL" | "GROWTH";
const QUOTE_LIMIT = 45;
/** 남은 공시 자동 이어받기: 한 번 끝나고 잠깐 쉬었다가 다음 묶음 (서버가 한 번에 15건·20초씩만 처리) */
const AUTO_GAP_MS = 2_500;
const AUTO_BUSY_GAP_MS = 8_000;
const AUTO_MAX_ROUNDS = 40;

/** [DART 공시 레이더] 오늘/전일 공시 중 큰 계약·자사주·제3자 유증·기술이전·빅테크/빅파마만 */
export function DartRadarPanel() {
  const { selectStock, selected, autoRefreshTick } = useApp();
  const [day, setDay] = useState<RadarDay>("today");
  const [tag, setTag] = useState<TagFilter>("ALL");
  /** [3년 고성장주] 칩에서만 쓰는 "최근 30일" 보기 (아니면 오늘·전일 버튼을 그대로 따름) */
  const [growthRecent, setGrowthRecent] = useState(false);
  const { data, error, loading, refreshing, refresh, retry } = useRadarData(
    `dart:${day}`,
    (_force, signal) => api.getRadarDart(day, signal),
    60_000,
  );

  // 남은 공시가 있으면 [이어서 더 불러오기]를 누르지 않아도 알아서 다음 묶음을 받음.
  // 같은 개수에서 세 번 연속 줄지 않거나(차단·쉬는 중) 오류가 나면 멈추고 버튼을 보여 줌.
  const auto = useRef({ last: -1, same: 0, busy: 0, rounds: 0 });
  const [autoStopped, setAutoStopped] = useState(false);
  const resetAuto = () => {
    auto.current = { last: -1, same: 0, busy: 0, rounds: 0 };
    setAutoStopped(false);
  };
  useEffect(resetAuto, [day]);
  const pending = data?.pending_count ?? 0;
  const busy = data?.busy ?? false;
  useEffect(() => {
    if (!data || loading || refreshing || error || autoStopped) return;
    if (pending <= 0 && !busy) {
      auto.current = { last: -1, same: 0, busy: 0, rounds: 0 };
      return;
    }
    const a = auto.current;
    // 다른 화면이 같은 날짜를 훑는 중(busy)이면 기다리기만 하므로 "안 줄어듦"으로 세지 않음
    if (busy) a.busy += 1;
    else {
      a.same = pending === a.last ? a.same + 1 : 0;
      a.last = pending;
    }
    a.rounds += 1;
    if (a.same >= 3 || a.busy > 12 || a.rounds > AUTO_MAX_ROUNDS) {
      setAutoStopped(true);
      return;
    }
    const t = setTimeout(() => {
      if (document.visibilityState === "visible") void refresh();
      else setAutoStopped(true);
    }, busy ? AUTO_BUSY_GAP_MS : AUTO_GAP_MS);
    return () => clearTimeout(t);
  }, [data, pending, busy, loading, refreshing, error, autoStopped, refresh]);
  // 다른 앱을 보다가 돌아오면 멈췄던 자동 이어받기를 다시 시작
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") resetAuto();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  const autoRunning = pending > 0 && !error && !autoStopped;
  const continueNow = () => {
    resetAuto();
    void refresh();
  };

  // [3년 고성장주] 칩: 고성장주들의 최근 30일 눈여겨볼 공시 (오늘·전일과 따로, 서버 3시간 저장)
  const growth = useRadarData(
    "growth-notable",
    (force, signal) => api.getRadarGrowthDisclosures(force, signal),
    10 * 60_000,
  );
  const growthCodes = useMemo(() => new Set(growth.data?.codes ?? []), [growth.data]);
  const growthItems = useMemo(() => growth.data?.items ?? [], [growth.data]);
  const isGrowth = tag === "GROWTH";

  const items = useMemo(() => data?.items ?? [], [data]);
  // 고성장주 + 오늘/전일: 그날 레이더에 걸린 고성장주 공시 + 30일 모음 중 그날 접수분 (같은 공시는 한 번만)
  const growthDayItems = useMemo(() => {
    const out = items.filter((i) => growthCodes.has(i.stock.stock_code));
    const seen = new Set(out.map((i) => i.rcept_no));
    if (data?.target_date) {
      for (const g of growthItems) if (g.rcept_dt === data.target_date && !seen.has(g.rcept_no)) out.push(g);
    }
    return out;
  }, [items, growthItems, growthCodes, data?.target_date]);
  const growthShown = growthRecent ? growthItems : growthDayItems;
  const shown = isGrowth ? growthShown : tag === "ALL" ? items : items.filter((i) => i.tags.includes(tag));
  const { quotes, loading: quotesLoading } = useQuotes(
    shown.slice(0, QUOTE_LIMIT).map((i) => i.stock.stock_code),
    autoRefreshTick,
  );

  const chips = [
    { id: "ALL" as TagFilter, label: "전체", count: items.length },
    { id: "GROWTH" as TagFilter, label: "3년 고성장주", count: growth.data ? growthShown.length : undefined },
    ...RADAR_TAGS.map((t) => ({ id: t as TagFilter, label: RADAR_TAG_LABEL[t], count: items.filter((i) => i.tags.includes(t)).length })),
  ];
  const growthRecentView = isGrowth && growthRecent;
  const syncedLabel = growthRecentView
    ? growth.data?.synced_at
      ? `${hhmm(growth.data.synced_at)} 확인`
      : null
    : data?.synced_at
      ? `${hhmm(data.synced_at)} 기준`
      : null;
  const view = growthRecentView
    ? { data: growth.data, error: growth.error, loading: growth.loading, retry: growth.retry }
    : { data, error, loading, retry };
  const dayLabel = day === "today" ? "오늘" : "전일";

  return (
    <div className="flex flex-col gap-3">
      <SyncBar
        syncedLabel={syncedLabel}
        refreshing={growthRecentView ? growth.refreshing : refreshing}
        onRefresh={growthRecentView ? growth.refresh : refresh}
      >
        <Segmented<RadarDay | "recent">
          label="공시 날짜"
          value={growthRecentView ? "recent" : day}
          onChange={(v) => {
            if (v === "recent") setGrowthRecent(true);
            else {
              setGrowthRecent(false);
              setDay(v);
            }
          }}
          items={[
            { value: "today", label: "오늘 공시" },
            { value: "prev", label: "전일 공시" },
            ...(isGrowth ? [{ value: "recent" as const, label: "최근 30일" }] : []),
          ]}
        />
      </SyncBar>

      {!growthRecentView && data && pending > 0 && (autoRunning ? (
        <p
          role="status"
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 text-base font-semibold text-muted"
        >
          <ChevronsDown className="size-5 animate-bounce" aria-hidden />
          남은 공시 {pending}건을 알아서 이어서 확인하고 있어요…
        </p>
      ) : (
        <button
          type="button"
          onClick={continueNow}
          disabled={refreshing}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 text-base font-semibold transition-colors hover:bg-surface-2 disabled:opacity-60"
        >
          <ChevronsDown className={`size-5 ${refreshing ? "animate-bounce" : ""}`} aria-hidden />
          {refreshing ? "공시 원문을 확인하는 중…" : `이어서 더 불러오기 (남은 공시 ${pending}건)`}
        </button>
      ))}

      {growthRecentView ? (
        <HintLine>
          3년 고성장주 {growthCodes.size || ""}곳이 최근 {growth.data?.days ?? 30}일 동안 낸 공시 가운데 큰 계약, 자사주, 기술이전처럼
          눈여겨볼 것만 모았어요. 오늘·전일 공시와 따로 3시간마다 새로 확인해요.
        </HintLine>
      ) : isGrowth ? (
        <HintLine>
          3년 고성장주 {growthCodes.size || ""}곳이 {dayLabel}{data && day === "prev" ? `(${monthDay(data.target_date)})` : ""} 낸 공시
          가운데 눈여겨볼 것만 모았어요. 최근 30일치는 [최근 30일]을 눌러 보세요.
        </HintLine>
      ) : (
        <HintLine>
          코스피·코스닥 {dayLabel} 공시{data && day === "prev" ? `(${monthDay(data.target_date)})` : ""} 가운데 큰 계약, 자사주,
          제3자 유상증자, 기술이전처럼 눈여겨볼 것만 골랐어요.
          {data && data.scanned_count > 0 ? ` 지금까지 ${data.scanned_count.toLocaleString("ko-KR")}건을 훑었어요.` : ""}
        </HintLine>
      )}

      {view.data && <NoticeList notices={view.data.notices} />}

      <ScrollChips<TagFilter> label="공시 종류 고르기" items={chips} value={tag} onChange={setTag} />

      {view.loading && !view.data ? (
        <div className="rounded-2xl border border-line p-5" aria-busy="true">
          <p className="mb-3 text-[0.9375rem] text-muted">
            {growthRecentView ? "고성장주 공시를 모으고 있어요…" : `${dayLabel} 공시를 훑어보고 있어요…`} 처음에는 30초쯤 걸릴 수 있어요.
          </p>
          <SkeletonLines rows={5} />
        </div>
      ) : view.error && !view.data ? (
        <ErrorBox message={view.error} onRetry={view.retry} />
      ) : shown.length === 0 ? (
        <EmptyBox>
          {growthRecentView
            ? `최근 ${growth.data?.days ?? 30}일 동안 고성장주에서 눈여겨볼 공시가 없어요.`
            : isGrowth
            ? `${dayLabel} 고성장주에서 눈여겨볼 공시가 없어요. [최근 30일]을 눌러 보세요.`
            : items.length === 0
            ? data?.synced_at
              ? `${dayLabel} 아직 레이더에 걸린 공시가 없어요.`
              : "아직 공시를 확인하지 못했어요. 잠시 뒤 [새로고침]을 눌러 주세요."
            : "이 종류의 공시는 없어요. 다른 칩을 골라 보세요."}
        </EmptyBox>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((it) => (
            <DartCard
              key={it.rcept_no}
              item={it}
              day={growthRecentView ? "prev" : day}
              growth={!isGrowth && growthCodes.has(it.stock.stock_code)}
              quote={quotes[it.stock.stock_code]}
              quotesLoading={quotesLoading}
              selected={selected?.stock_code === it.stock.stock_code}
              onSelect={() => selectStock(it.stock)}
            />
          ))}
        </ul>
      )}
      {view.data && view.error && <p className="text-sm text-muted">새로고침 실패: {view.error}</p>}
    </div>
  );
}

function DartCard({
  item,
  day,
  growth,
  quote,
  quotesLoading,
  selected,
  onSelect,
}: {
  item: RadarDartItem;
  day: RadarDay;
  /** 3년 고성장주에 드는 회사 */
  growth: boolean;
  quote: StockQuote | null | undefined;
  quotesLoading: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const when = day === "today" ? `${hhmm(item.found_at)} 확인` : monthDay(item.rcept_dt);
  return (
    <li className={`overflow-hidden rounded-2xl border transition-colors ${selected ? "border-primary/50 bg-surface-2" : "border-line"}`}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className="flex w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-surface-2/70"
      >
        <span className="flex flex-wrap items-center gap-1.5">
          {item.tags.map((t) => (
            <Badge key={t} tone="info">
              {RADAR_TAG_LABEL[t]}
            </Badge>
          ))}
          <ImpactBadge impact={item.impact} />
          {growth && <Badge tone="up">3년 고성장주</Badge>}
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-lg font-bold">{item.stock.stock_name}</span>
          {quote ? (
            <ChangeRate rate={quote.change_pct} className="shrink-0 text-base" />
          ) : quote === undefined && quotesLoading ? (
            <span className="skeleton inline-block h-4 w-14 shrink-0" aria-label="등락률 불러오는 중" />
          ) : null}
          <span className="ml-auto shrink-0 text-sm text-muted tabular-nums">{when}</span>
        </span>
        <span className="text-base font-semibold leading-snug break-keep">{item.headline}</span>
        <span className="text-[0.9375rem] leading-relaxed text-muted break-keep">
          {item.summary}
          {item.ai_generated && (
            <span className="ml-1.5 rounded-md bg-surface-3 px-1.5 py-0.5 align-middle text-xs font-semibold">AI</span>
          )}
        </span>
      </button>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
        {item.chips.map((c) => (
          <span key={`${c.label}-${c.value}`} className="max-w-full truncate rounded-lg bg-surface-2 px-2.5 py-1 text-sm">
            <span className="text-muted">{c.label}</span> <b className="font-semibold">{c.value}</b>
          </span>
        ))}
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto flex min-h-12 items-center gap-1 rounded-xl px-3 text-[0.9375rem] font-semibold transition-colors hover:bg-surface-2"
        >
          DART 원문
          <ExternalLink className="size-4" aria-hidden />
          <span className="sr-only">(새 창)</span>
        </a>
      </div>
    </li>
  );
}
