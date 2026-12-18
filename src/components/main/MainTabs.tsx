"use client";

import { useState, type ReactNode } from "react";
import { Flame, Layers, Radar, ScanSearch, Star, TrendingUp } from "lucide-react";
import { Tabs, TabPanel } from "@/components/ui/Tabs";
import { Card } from "@/components/ui/Card";
import { useApp } from "@/components/layout/AppProvider";
import { WatchlistView } from "./WatchlistView";
import { LeadingStocksView } from "./LeadingStocksView";
import { RadarView } from "./radar/RadarView";
import { SurgeView } from "./SurgeView";
import { ThemeRankView } from "./ThemeRankView";
import { ScreenerView } from "./ScreenerView";

type MainTab = "watchlist" | "screener" | "leading" | "radar" | "surge" | "themes";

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
  // 처음 열면 늘 보던 [내 관심종목]부터 보여 줍니다 (오늘의 후보·돈 몰리는 곳·레이더·급등주·테마 순위는 탭으로 이동).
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
          {
            key: "watchlist",
            label: (
              <Label
                icon={<Star className={ic} aria-hidden />}
                short="관심종목"
                long="내 관심종목"
                extra={<span className="rounded-md bg-surface-3 px-1.5 text-sm tabular-nums">{watchlist.length}</span>}
              />
            ),
          },
          { key: "screener", label: <Label icon={<ScanSearch className={ic} aria-hidden />} short="오늘의 후보" long="오늘의 후보" /> },
          { key: "leading", label: <Label icon={<Flame className={ic} aria-hidden />} short="돈 몰리는 곳" long="오늘 돈 몰리는 곳" /> },
          { key: "radar", label: <Label icon={<Radar className={ic} aria-hidden />} short="공시 레이더" long="공시·테마 레이더" /> },
          { key: "surge", label: <Label icon={<TrendingUp className={ic} aria-hidden />} short="급등주" long="급등 장대양봉" /> },
          { key: "themes", label: <Label icon={<Layers className={ic} aria-hidden />} short="테마 순위" long="테마 순위" /> },
        ]}
      />
      <TabPanel idPrefix="main" tabKey={tab}>
        {tab === "watchlist" && <WatchlistView />}
        {tab === "screener" && <ScreenerView />}
        {tab === "leading" && <LeadingStocksView />}
        {tab === "radar" && <RadarView />}
        {tab === "surge" && <SurgeView />}
        {tab === "themes" && <ThemeRankView />}
      </TabPanel>
    </Card>
  );
}
