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
  // 처음 열면 늘 보던 [내 관심종목]부터 보여 줍니다 (히트맵·돈 몰리는 곳은 탭으로 이동).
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
