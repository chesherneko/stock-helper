"use client";

import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { GrowthDisclosureItem, GrowthDisclosureKind } from "@/types";
import { GROWTH_DISC_KINDS, GROWTH_DISC_KIND_LABEL, RADAR_TAG_LABEL } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { Badge } from "@/components/ui/Badge";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList } from "@/components/detail/DetailCommon";
import { EmptyBox, HintLine, ImpactBadge, ScrollChips, SyncBar, hhmm, monthDay, useRadarData } from "./radarCommon";

type KindFilter = GrowthDisclosureKind | "ALL";
const PAGE = 30;

/** [3년 고성장주 → 최근 공시] 고성장주들의 최근 30일 공시를 최신순으로 */
export function GrowthDisclosures() {
  const { selectStock, selected } = useApp();
  const [kind, setKind] = useState<KindFilter>("ALL");
  const [limit, setLimit] = useState(PAGE);
  const { data, error, loading, refreshing, refresh, retry } = useRadarData(
    "growth-disc",
    (force, signal) => api.getRadarGrowthDisclosures(force, signal),
    10 * 60_000,
  );
  const items = useMemo(() => data?.items ?? [], [data]);
  const shown = kind === "ALL" ? items : items.filter((i) => i.kind === kind);
  const companies = new Set(items.map((i) => i.stock.stock_code)).size;

  const chips = [
    { id: "ALL" as KindFilter, label: "전체", count: items.length },
    ...GROWTH_DISC_KINDS.map((k) => ({ id: k as KindFilter, label: GROWTH_DISC_KIND_LABEL[k], count: items.filter((i) => i.kind === k).length })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <SyncBar syncedLabel={data?.synced_at ? `${hhmm(data.synced_at)} 확인` : null} refreshing={refreshing} onRefresh={refresh} />
      <HintLine>
        고성장주 {data?.total ?? ""}곳이 최근 {data?.days ?? 30}일 동안 낸 공시예요.
        {data && data.total > 0 ? ` 이 중 ${companies}곳이 공시를 냈어요.` : ""} 큰 계약·자사주 같은 건 [눈여겨볼 공시]에 모았어요.
      </HintLine>
      {data && <NoticeList notices={data.notices} />}
      <ScrollChips<KindFilter>
        label="공시 종류 고르기"
        items={chips}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setLimit(PAGE);
        }}
      />

      {loading && !data ? (
        <div className="rounded-2xl border border-line p-5" aria-busy="true">
          <p className="mb-3 text-[0.9375rem] text-muted">고성장주 공시를 모으고 있어요… 처음에는 20초쯤 걸릴 수 있어요.</p>
          <SkeletonLines rows={5} />
        </div>
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : shown.length === 0 ? (
        <EmptyBox>{items.length === 0 ? "최근 공시를 아직 받지 못했어요. 잠시 뒤 [새로고침]을 눌러 주세요." : "이 종류의 공시는 없어요. 다른 칩을 골라 보세요."}</EmptyBox>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {shown.slice(0, limit).map((d) => (
              <DisclosureRow
                key={d.rcept_no}
                item={d}
                selected={selected?.stock_code === d.stock.stock_code}
                onSelect={() => selectStock(d.stock)}
              />
            ))}
          </ul>
          {shown.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE)}
              className="min-h-12 rounded-xl bg-surface-2 px-4 text-base font-semibold transition-colors hover:bg-surface-3"
            >
              더 보기 ({shown.length - limit}건 남음)
            </button>
          )}
        </>
      )}
      {data && error && <p className="text-sm text-muted">새로고침 실패: {error}</p>}
    </div>
  );
}

function DisclosureRow({ item, selected, onSelect }: { item: GrowthDisclosureItem; selected: boolean; onSelect: () => void }) {
  const notable = item.kind === "NOTABLE";
  return (
    <li className={`overflow-hidden rounded-2xl border ${selected ? "border-primary/50 bg-surface-2" : "border-line"}`}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className="flex w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-surface-2/70"
      >
        <span className="flex flex-wrap items-center gap-1.5">
          {notable ? (
            <Badge tone="info">{GROWTH_DISC_KIND_LABEL[item.kind]}</Badge>
          ) : (
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-sm font-semibold text-muted dark:bg-surface-3">
              {GROWTH_DISC_KIND_LABEL[item.kind]}
            </span>
          )}
          {item.radar?.tags.map((t) => (
            <Badge key={t} tone="info">
              {RADAR_TAG_LABEL[t]}
            </Badge>
          ))}
          {item.radar && <ImpactBadge impact={item.radar.impact} />}
          <span className="ml-auto text-sm text-muted tabular-nums">{monthDay(item.rcept_dt)}</span>
        </span>
        <span className="truncate text-lg font-bold">{item.stock.stock_name}</span>
        <span className="text-base font-semibold leading-snug break-keep">{item.radar?.headline ?? item.report_nm}</span>
        {item.radar && (
          <span className="text-[0.9375rem] leading-relaxed text-muted break-keep">
            {item.radar.summary}
            {item.radar.ai_generated && (
              <span className="ml-1.5 rounded-md bg-surface-3 px-1.5 py-0.5 align-middle text-xs font-semibold">AI</span>
            )}
          </span>
        )}
      </button>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-1">
        {item.flr_nm && item.flr_nm !== item.stock.stock_name && <span className="text-sm text-muted">제출: {item.flr_nm}</span>}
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
