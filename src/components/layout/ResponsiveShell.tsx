"use client";

import { useCallback, useEffect, useState } from "react";
import { useMediaQuery, WIDE_QUERY } from "@/lib/client/useMediaQuery";
import { MainTabs } from "@/components/main/MainTabs";
import { DetailPanel } from "@/components/detail/DetailPanel";
import { DetailDrawer } from "@/components/detail/DetailDrawer";
import { useApp } from "./AppProvider";
import { TopBriefingBar } from "./TopBriefingBar";
import { PinModal } from "./PinModal";

/**
 * SPEC 3.1 반응형 셸
 * - ≥ 900px: 상단 고정 바 + 좌측 메인(55%) + 우측 상세(45%, 고정)
 * - < 900px: 1단 리스트 + 종목 선택 시 오른쪽 슬라이드 서랍
 */
export function ResponsiveShell({ supabaseReady }: { supabaseReady: boolean }) {
  const { selectionSeq, toast, dataSource } = useApp();
  const isWide = useMediaQuery(WIDE_QUERY, true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (selectionSeq > 0 && !isWide) setDrawerOpen(true);
  }, [selectionSeq, isWide]);

  useEffect(() => {
    if (isWide) setDrawerOpen(false);
  }, [isWide]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const demoMode = !supabaseReady || dataSource === "memory";

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBriefingBar />

      {demoMode && (
        <div
          role="status"
          className="border-b-2 border-yellow-500 bg-yellow-50 px-4 py-2 text-base text-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-100"
        >
          🧪 <strong>데모 모드</strong> — Supabase 설정이 비어 있어 관심종목을 서버 메모리에 임시
          저장합니다 (서버를 재시작하면 초기화). <code className="font-mono">.env.local</code>에
          Supabase 주소와 키를 넣고 서버를 다시 켜면 실제 DB에 저장됩니다.
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1800px] flex-1 gap-4 p-3 wide:p-5">
        <div className="w-full min-w-0 wide:w-[55%]">
          <MainTabs />
        </div>
        {isWide && (
          <aside
            aria-label="종목 상세"
            className="sticky top-[calc(var(--topbar-h,10rem)+1rem)] hidden max-h-[calc(100dvh-var(--topbar-h,10rem)-2rem)] w-[45%] min-w-0 self-start overflow-y-auto rounded-2xl border border-line bg-surface p-4 wide:block"
          >
            <DetailPanel />
          </aside>
        )}
      </main>

      {!isWide && <DetailDrawer open={drawerOpen} onClose={closeDrawer} />}

      <PinModal />

      {toast && (
        <div
          key={toast.id}
          role={toast.tone === "error" ? "alert" : "status"}
          className={`fixed bottom-4 left-1/2 z-50 w-[min(92vw,480px)] -translate-x-1/2 rounded-xl border-2 px-4 py-3 text-base font-bold shadow-xl ${
            toast.tone === "error"
              ? "border-up bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100"
              : "border-line bg-surface text-ink"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
