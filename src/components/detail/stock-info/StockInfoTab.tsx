"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FinancialResponse, PeerStockItem, StockOverviewResponse, StockSearchItem } from "@/types";
import { api } from "@/lib/client/api";
import { useStockResource } from "@/lib/client/useStockResource";
import { useAutoRetry } from "@/lib/client/useAutoRetry";
import { useApp } from "@/components/layout/AppProvider";
import { ErrorBox, NoticeList, RefreshRow } from "../DetailCommon";
import { QuickJumpBar } from "./QuickJumpBar";
import { KeyInfoCard } from "./KeyInfoCard";
import { PerformanceCard } from "./PerformanceCard";
import { FinanceCard } from "./FinanceCard";
import { DividendCard } from "./DividendCard";
import { PeerCompareCard } from "./PeerCompareCard";
import { AnalystCard } from "./AnalystCard";
import { sectionDomId, type SectionId } from "./common";

/** 재무(Open DART) 자료를 쓰는 항목 */
const FIN_SECTIONS: ReadonlySet<SectionId> = new Set<SectionId>(["performance", "finance", "dividend"]);

const fetchFinancials = (code: string, force: boolean, signal: AbortSignal) => api.getFinancials(code, force, signal);

export interface OverviewState {
  data: StockOverviewResponse | null;
  loading: boolean;
  error: string | null;
  refreshing: boolean;
  refresh: () => void;
  retry: () => void;
}

/**
 * [종목 정보] 탭: overview(시세·수급·업계·애널리스트, 빠름)와 financials(재무·실적·배당, 느림)를 따로 받아
 * 먼저 온 쪽 카드부터 그립니다. overview 는 헤더 시세와 함께 쓰려고 DetailPanel 에서 받아 넘겨 줍니다.
 * 위 칩으로 고른 항목의 카드 하나만 보여 줍니다 (종목이 바뀌면 주요정보부터).
 */
export function StockInfoTab({ stock, overview }: { stock: StockSearchItem; overview: OverviewState }) {
  const { selectStock } = useApp();
  const [section, setSection] = useState<SectionId>("key");
  // 아래로 내려 둔 채 다른 항목을 고르면 새 카드의 첫머리가 보이도록.
  // 탭을 처음 열 때는 스크롤을 건드리지 않음 (개발 모드에서 effect 가 두 번 돌아도 항목이 실제로 바뀔 때만).
  const shownSection = useRef(section);
  useEffect(() => {
    if (shownSection.current === section) return;
    shownSection.current = section;
    document.getElementById(sectionDomId(section))?.scrollIntoView({ block: "nearest" });
  }, [section]);
  const fin = useStockResource<FinancialResponse>(stock.stock_code, fetchFinancials);
  const autoRetry = useAutoRetry(!!fin.data?.summary?.ai_retry, fin.reload, stock.stock_code);
  const s = fin.data?.summary ?? null;
  const ov = overview.data && overview.data.stockCode === stock.stock_code ? overview.data : null;
  const ovLoading = overview.loading || (!ov && !overview.error);

  // 경쟁사 행 → 종목표에서 시장·업종을 찾아 상세 전환 (못 찾으면 이름·코드만으로)
  const onSelectPeer = useCallback(
    async (p: PeerStockItem) => {
      let item: StockSearchItem = { stock_code: p.stockCode, stock_name: p.stockName, market: "UNKNOWN", custom_sector: "기타" };
      try {
        const res = await api.search(p.stockCode);
        item = res.items.find((i) => i.stock_code === p.stockCode) ?? item;
      } catch {
        /* 이름·코드만으로 전환 */
      }
      // 새 종목은 맨 위(헤더)부터 보이도록 상세 패널·서랍 스크롤을 올림
      let box: HTMLElement | null = document.getElementById(sectionDomId("peers"));
      while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) {
        box = box.parentElement;
      }
      selectStock(item);
      box?.scrollTo({ top: 0 });
    },
    [selectStock],
  );

  const notices = [...new Set([...(ov?.notices ?? []), ...(fin.data?.notices ?? [])])];

  return (
    <div className="flex flex-col gap-4">
      <QuickJumpBar value={section} onChange={setSection} />

      {overview.error && !ov && <ErrorBox message={overview.error} onRetry={overview.retry} />}
      {ov?.stale && (
        <p role="status" className="rounded-xl bg-surface-2 px-4 py-3 text-base text-muted">
          네이버 금융에 연결하지 못해 마지막으로 받은 정보를 보여 드려요.
        </p>
      )}

      {section === "key" && (
        <KeyInfoCard overview={ov} loading={ovLoading} intro={s?.companyIntro} introLoading={fin.loading} />
      )}
      {section === "performance" && <PerformanceCard series={s?.performanceSeries} loading={fin.loading} />}
      {section === "finance" && (
      <FinanceCard
        stockName={stock.stock_name}
        data={fin.data}
        loading={fin.loading}
        error={fin.error}
        onRetry={fin.retry}
        onRefresh={fin.refresh}
        refreshing={fin.refreshing}
        autoRetry={autoRetry}
      />
      )}
      {section === "dividend" && (
        <DividendCard dividend={s?.dividend} fallback={ov?.dividendFallback ?? null} loading={fin.loading} />
      )}
      {section === "peers" && <PeerCompareCard peers={ov?.peers ?? null} loading={ovLoading} onSelect={onSelectPeer} />}
      {section === "analyst" && (
        <AnalystCard analyst={ov?.analyst ?? null} price={ov?.quote?.price ?? null} loading={ovLoading} />
      )}

      <NoticeList notices={notices} />
      {/* 새로고침은 하나만: 실적·재무·배당은 DART 재무, 나머지는 네이버 시세 정보를 다시 받음 */}
      {FIN_SECTIONS.has(section)
        ? s && <RefreshRow generatedAt={s.generated_at} cached={fin.data?.cached ?? false} refreshing={fin.refreshing} onRefresh={fin.refresh} />
        : ov && <RefreshRow generatedAt={ov.fetchedAt} cached={false} refreshing={overview.refreshing} onRefresh={overview.refresh} />}
      <p className="text-sm text-muted">시세·수급·업계·증권사 정보: 네이버 금융 · 재무·배당: Open DART. 투자 판단은 본인 책임이에요.</p>
    </div>
  );
}
