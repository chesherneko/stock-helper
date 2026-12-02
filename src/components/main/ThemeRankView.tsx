"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { ThemeRankDay, ThemeRankGroup, ThemeRankResponse } from "@/types";
import { marketLabel, toStockItem } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { useStockResource } from "@/lib/client/useStockResource";
import { won } from "@/lib/format/money";
import { hhmm, monthDay } from "@/lib/format/date";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { StockAvatar } from "@/components/ui/StockAvatar";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { LoadingBox } from "@/components/ui/Skeleton";
import { EmptyBox, ErrorBox, HintLine, MiniTag, NoticeList } from "@/components/ui/Notice";

/**
 * [테마 순위] 6번째 메인 탭.
 * 15% 넘게 오른 종목을 네이버 테마로 묶어 종목 수가 많은 순. 테마를 누르면 바로 아래로 종목이 펼쳐짐.
 * 당일: 새로고침한 시점 기준(서버 2분 캐시) · 전일: 저장된 지난 거래일 장 마감 결과
 */

const TOP_N = 10;
/** 당일은 서버가 2분마다 새로 계산하므로 브라우저는 1분, 전일은 하루 동안 바뀌지 않으므로 1시간 */
const TTL_MS: Record<ThemeRankDay, number> = { today: 60_000, prev: 60 * 60_000 };
const DAY_CHIPS = [
  { id: "today", label: "당일" },
  { id: "prev", label: "전일" },
] as const;

export function ThemeRankView() {
  const { autoRefreshTick } = useApp();
  const [day, setDay] = useState<ThemeRankDay>("today");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const { data, error, loading, refreshing, refresh, retry, reload } = useStockResource<ThemeRankResponse>(
    day,
    (d, force, signal) => api.getThemeRank(d as ThemeRankDay, force, signal),
    { kind: "theme-rank", ttlMs: TTL_MS[day] },
  );

  // 장중 자동 갱신을 켜 두면 당일 순위도 조용히 다시 받음
  const lastTick = useRef(autoRefreshTick);
  useEffect(() => {
    if (autoRefreshTick === lastTick.current) return;
    lastTick.current = autoRefreshTick;
    if (day === "today") void reload();
  }, [autoRefreshTick, day, reload]);

  const changeDay = (d: ThemeRankDay) => {
    setDay(d);
    setOpen(new Set());
    setShowAll(false);
  };
  const toggle = (no: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(no)) next.delete(no);
      else next.add(no);
      return next;
    });

  const rank = data?.day === day ? data.rank : null;
  const themes = rank?.themes ?? [];
  const shown = showAll ? themes : themes.slice(0, TOP_N);

  return (
    <section aria-label="테마 순위" className="flex flex-col gap-3 px-2">
      <div className="flex flex-wrap items-center gap-2">
        <ChipGroup<ThemeRankDay> layout="scroll" label="당일·전일 고르기" items={DAY_CHIPS} value={day} onChange={changeDay} />
        <div className="ml-auto flex items-center gap-2">
          {rank && (
            <span className="text-sm text-muted tabular-nums">
              {day === "prev" || rank.final
                ? `${monthDay(rank.trade_date)} 장 마감 기준`
                : `${hhmm(rank.updated_at)} 기준${data?.stale ? " · 이전 결과" : ""}`}
            </span>
          )}
          {day === "today" && <RefreshButton refreshing={refreshing} onRefresh={refresh} />}
        </div>
      </div>
      {rank && (
        <HintLine>
          {rank.min_change_pct}% 넘게 오른 종목 <b className="text-ink">{rank.rising_count}개</b> 중 테마가 있는{" "}
          {rank.tagged_count}개를 테마별로 묶어, 종목이 많은 테마부터 보여 드려요. 한 종목이 여러 테마에 들어 있으면 테마마다
          한 번씩 셌어요.
        </HintLine>
      )}
      {data && <NoticeList notices={data.notices} />}

      {loading && !data ? (
        <LoadingBox message="오른 종목을 테마별로 모으고 있어요…" />
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : !rank ? null : themes.length === 0 ? (
        <EmptyBox>
          {rank.rising_count === 0
            ? `${rank.min_change_pct}% 넘게 오른 종목이 아직 없어요.`
            : "같은 테마로 2종목 이상 묶이는 곳이 없어요."}
        </EmptyBox>
      ) : (
        <>
          <ol className="overflow-hidden rounded-2xl border border-line">
            {shown.map((t, idx) => (
              <ThemeRow key={t.theme_no} rankNo={idx + 1} theme={t} open={open.has(t.theme_no)} onToggle={() => toggle(t.theme_no)} />
            ))}
          </ol>
          {themes.length > TOP_N && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="min-h-12 rounded-xl bg-surface-2 px-4 text-base font-semibold transition-colors hover:bg-surface-3"
            >
              {showAll ? "접기" : `더 보기 (${themes.length - TOP_N}개 테마 더)`}
            </button>
          )}
        </>
      )}
      {data && error && <p className="text-sm text-muted">새로고침 실패: {error}</p>}
    </section>
  );
}

function ThemeRow({ rankNo, theme, open, onToggle }: { rankNo: number; theme: ThemeRankGroup; open: boolean; onToggle: () => void }) {
  const { selectStock, selected, watchlist } = useApp();
  const panelId = `theme-${theme.theme_no}`;
  return (
    <li className={rankNo > 1 ? "border-t border-line" : ""}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-2/70"
      >
        <span className="w-6 shrink-0 font-bold text-muted tabular-nums">{rankNo}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[1.0625rem] font-semibold">{theme.theme_name}</span>
          <span className="block text-sm text-muted">
            <b className="text-ink tabular-nums">{theme.count}종목</b> · 평균 <ChangeRate rate={theme.avg_change_pct} className="text-sm" />
          </span>
        </span>
        <ChevronDown className={`size-5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <ul id={panelId} className="mx-3 mb-3 overflow-hidden rounded-xl bg-surface-2">
          {theme.stocks.map((s, i) => {
            const isSel = selected?.stock_code === s.stock_code;
            const watched = watchlist.some((w) => w.stock_code === s.stock_code);
            return (
              <li key={s.stock_code} className={i ? "border-t border-line" : ""}>
                <button
                  type="button"
                  aria-current={isSel ? "true" : undefined}
                  onClick={() => selectStock(toStockItem(s))}
                  className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors ${
                    isSel ? "bg-surface-3" : "hover:bg-surface-3/70"
                  }`}
                >
                  <StockAvatar name={s.stock_name} sector={s.custom_sector} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">{s.stock_name}</span>
                    <span className="flex flex-wrap items-center gap-1 text-sm text-muted">
                      {marketLabel(s.market)}
                      {watched && <MiniTag>관심종목</MiniTag>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-base font-semibold tabular-nums">{won(s.price)}</span>
                    <ChangeRate rate={s.change_pct} className="text-sm" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
