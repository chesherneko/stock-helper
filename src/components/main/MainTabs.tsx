"use client";

import { useState } from "react";
import { Flame, LayoutGrid, Star } from "lucide-react";
import { Tabs, TabPanel } from "@/components/ui/Tabs";
import { Card } from "@/components/ui/Card";
import { useApp } from "@/components/layout/AppProvider";
import { MarketHeatmap } from "./MarketHeatmap";
import { WatchlistView } from "./WatchlistView";
import { LeadingStocksView } from "./LeadingStocksView";

type MainTab = "heatmap" | "watchlist" | "leading";

export function MainTabs() {
  const { watchlist } = useApp();
  // Phase 1 에서 실제로 동작하는 탭은 관심종목이므로 기본값으로 둡니다. (Phase 3 이후 히트맵 기본값 검토)
  const [tab, setTab] = useState<MainTab>("watchlist");
  const ic = "size-[1.1rem]";

  return (
    <Card className="flex flex-col gap-4 p-3 pb-4">
      <Tabs<MainTab>
        ariaLabel="메인 화면"
        idPrefix="main"
        value={tab}
        onChange={setTab}
        items={[
          { key: "heatmap", label: <><LayoutGrid className={ic} aria-hidden />시장 히트맵</> },
          {
            key: "watchlist",
            label: (
              <>
                <Star className={ic} aria-hidden />내 관심종목
                <span className="rounded-md bg-surface-3 px-1.5 text-sm tabular-nums">{watchlist.length}</span>
              </>
            ),
          },
          { key: "leading", label: <><Flame className={ic} aria-hidden />오늘 돈 몰리는 곳</> },
        ]}
      />
      <TabPanel idPrefix="main" tabKey={tab}>
        {tab === "heatmap" && <MarketHeatmap />}
        {tab === "watchlist" && <WatchlistView />}
        {tab === "leading" && <LeadingStocksView />}
      </TabPanel>
    </Card>
  );
}
