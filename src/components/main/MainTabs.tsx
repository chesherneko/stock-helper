"use client";

import { useState, type ReactNode } from "react";
import { Flame, LayoutGrid, Radar, Star, TrendingUp } from "lucide-react";
import { Tabs, TabPanel } from "@/components/ui/Tabs";
import { Card } from "@/components/ui/Card";
import { useApp } from "@/components/layout/AppProvider";
import { MarketHeatmap } from "./MarketHeatmap";
import { WatchlistView } from "./WatchlistView";
import { LeadingStocksView } from "./LeadingStocksView";
import { RadarView } from "./radar/RadarView";
import { SurgeView } from "./SurgeView";

type MainTab = "heatmap" | "watchlist" | "leading" | "radar" | "surge";

/** 좁은 칸(카드 폭 48rem 미만)에서는 짧은 이름으로 */
function Label({ icon, short, long, extra }: { icon: ReactNode; short: string; long: string; extra?: ReactNode }) {
  return (
    <>
      {icon}
      <span className="@3xl:hidden">{short}</span>
      <span className="hidden @3xl:inline">{long}</span>
      {extra}
    </>
  );
}

export function MainTabs() {
  const { watchlist } = useApp();
  // 처음 열면 늘 보던 [내 관심종목]부터 보여 줍니다 (히트맵·돈 몰리는 곳·레이더는 탭으로 이동).
  const [tab, setTab] = useState<MainTab>("watchlist");
  const ic = "size-[1.1rem] shrink-0";

  return (
    <Card className="@container flex flex-col gap-4 p-3 pb-4">
      <Tabs<MainTab>
        ariaLabel="메인 화면"
        idPrefix="main"
        value={tab}
        onChange={setTab}
        layout="grid"
        items={[
          { key: "heatmap", label: <Label icon={<LayoutGrid className={ic} aria-hidden />} short="히트맵" long="시장 히트맵" /> },
          {
            key: "watchlist",
            label: (
              <Label
                icon={<Star className={ic} aria-hidden />}
                short="관심종목"
                long="내 관심종목"
                extra={<span className="rounded-md px-1.5 text-sm tabular-nums ring-1 ring-current/40">{watchlist.length}</span>}
              />
            ),
          },
          { key: "leading", label: <Label icon={<Flame className={ic} aria-hidden />} short="돈 몰리는 곳" long="오늘 돈 몰리는 곳" /> },
          { key: "radar", label: <Label icon={<Radar className={ic} aria-hidden />} short="공시 레이더" long="공시·테마 레이더" /> },
          { key: "surge", label: <Label icon={<TrendingUp className={ic} aria-hidden />} short="급등주" long="급등 장대양봉" /> },
        ]}
      />
      <TabPanel idPrefix="main" tabKey={tab}>
        {tab === "heatmap" && <MarketHeatmap />}
        {tab === "watchlist" && <WatchlistView />}
        {tab === "leading" && <LeadingStocksView />}
        {tab === "radar" && <RadarView />}
        {tab === "surge" && <SurgeView />}
      </TabPanel>
    </Card>
  );
}
