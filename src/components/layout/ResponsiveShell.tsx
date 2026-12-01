"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, FlaskConical } from "lucide-react";
import { useMediaQuery, WIDE_QUERY } from "@/lib/client/useMediaQuery";
import { MainTabs } from "@/components/main/MainTabs";
import { DetailPanel } from "@/components/detail/DetailPanel";
import { DetailDrawer } from "@/components/detail/DetailDrawer";
import { useApp } from "./AppProvider";
import { TopBriefingBar } from "./TopBriefingBar";
import { PinModal } from "./PinModal";
import { WhatsNewModal } from "./WhatsNewModal";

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

      <main className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-4 p-4 wide:p-6">
        {demoMode && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-[0.9375rem] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
          >
            <FlaskConical className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p>
              <strong className="font-semibold">데모 모드</strong>로 실행 중이에요. 관심종목이 서버
              메모리에만 저장돼서 서버를 다시 켜면 사라집니다. <code className="rounded bg-amber-100 px-1 font-mono text-sm dark:bg-amber-500/20">.env.local</code>에
              Supabase 주소와 키를 넣으면 실제 DB에 저장돼요.
            </p>
          </div>
        )}

        <div className="flex flex-1 gap-6">
          <div className="w-full min-w-0 wide:w-[55%]">
            <MainTabs />
          </div>
          {isWide && (
            <aside
              aria-label="종목 상세"
              className="sticky top-[calc(var(--topbar-h,8rem)+1.5rem)] hidden [--detail-pad:1.5rem] max-h-[calc(100dvh-var(--topbar-h,8rem)-3rem)] w-[45%] min-w-0 self-start overflow-y-auto rounded-3xl border border-line bg-surface p-6 shadow-card wide:block"
            >
              <DetailPanel />
            </aside>
          )}
        </div>
      </main>

      {!isWide && <DetailDrawer open={drawerOpen} onClose={closeDrawer} />}

      <PinModal />
      <WhatsNewModal />

      {toast && (
        <div
          key={toast.id}
          role={toast.tone === "error" ? "alert" : "status"}
          className="fixed bottom-6 left-1/2 z-50 flex w-max max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-2xl bg-[#191f28] px-5 py-3.5 text-base font-medium text-white shadow-pop dark:bg-[#f2f4f6] dark:text-[#111318]"
        >
          {toast.tone === "error" && <CircleAlert className="size-5 shrink-0 text-[#ff6b6b]" aria-hidden />}
          {toast.text}
        </div>
      )}
    </div>
  );
}
