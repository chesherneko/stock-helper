"use client";

import { ExternalLink, Sparkles } from "lucide-react";
import { FS_DIV_LABEL, type FinancialPeriodRow, type FinancialResponse, type FinancialSummary, type SignalLevel } from "@/types";
import type { AutoRetryState } from "@/lib/client/useAutoRetry";
import { formatEok, formatPercent, krw } from "@/lib/format/money";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { AutoRetryNote, ErrorBox, SourceTag } from "@/components/ui/Notice";
import { StackBar } from "./charts/MiniBars";
import { CardSkeleton, Expand, InfoCard, Stat } from "./common";

const SIGNAL: Record<SignalLevel, { tone: BadgeTone; icon: string; label: string }> = {
  GREEN: { tone: "good", icon: "🟢", label: "재무 안정" },
  YELLOW: { tone: "neutral", icon: "🟡", label: "실적 부진" },
  RED: { tone: "danger", icon: "🔴", label: "상폐·자금난 주의" },
};

function debtLabel(ratio: number | null, financial: boolean): string {
  if (financial) return "금융업은 기준 제외";
  if (ratio === null) return "계산 불가";
  if (ratio <= 100) return "안정";
  if (ratio <= 200) return "보통";
  if (ratio <= 300) return "높음";
  return "매우 높음";
}

type RowDef = { key: keyof FinancialPeriodRow; label: string };
const BS_ROWS: RowDef[] = [
  { key: "total_assets", label: "자산총계" },
  { key: "total_liabilities", label: "부채총계" },
  { key: "total_equity", label: "자본총계" },
  { key: "cash_and_equivalents", label: "현금성자산" },
];

function debtRatioOf(r: FinancialPeriodRow): number | null {
  return r.total_equity !== null && r.total_liabilities !== null && r.total_equity > 0
    ? Math.round((r.total_liabilities / r.total_equity) * 1000) / 10
    : null;
}

/** 연간·분기 재무상태표 비교 표 (기존 재무 체크 탭에서 옮김) */
function BalanceTable({ s }: { s: FinancialSummary }) {
  const cols = [...s.annual, ...s.quarterly];
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[420px] text-base">
        <caption className="px-3 pt-2 text-left text-sm text-muted">
          단위: 억원 · {FS_DIV_LABEL[s.fs_div]} · 파란색·마이너스는 적자(감소)
        </caption>
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2 text-left text-sm font-semibold text-muted">
              항목
            </th>
            {cols.map((c) => (
              <th key={c.period} scope="col" className="whitespace-nowrap px-3 py-2 text-right text-sm font-bold">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {BS_ROWS.map((row) => (
            <tr key={row.key} className="border-t border-line">
              <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-semibold text-muted">
                {row.label}
              </th>
              {cols.map((c) => {
                const v = c[row.key] as number | null;
                return (
                  <td key={c.period} className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${v !== null && v < 0 ? "text-down" : ""}`}>
                    {formatEok(v)}
                  </td>
                );
              })}
            </tr>
          ))}
          {!s.metrics.is_financial_company && (
            <tr className="border-t border-line">
              <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-semibold text-muted">
                부채비율(%)
              </th>
              {cols.map((c) => (
                <td key={c.period} className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                  {formatPercent(debtRatioOf(c), false)}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** ③ 재무: 3초 신호등 · AI 2줄 해설 · 3칸 · 자산=자본+부채 막대 · 재무상태표 + DART 원문 */
export function FinanceCard({
  stockName,
  data,
  loading,
  error,
  onRetry,
  onRefresh,
  refreshing,
  autoRetry,
}: {
  stockName: string;
  data: FinancialResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  autoRetry: AutoRetryState;
}) {
  if (loading) return <CardSkeleton id="finance" title="재무" rows={4} />;
  if (error || !data) {
    return (
      <InfoCard id="finance" title="재무">
        <ErrorBox message={error ?? "재무 정보를 불러오지 못했어요."} onRetry={onRetry} />
      </InfoCard>
    );
  }
  const s = data.summary;
  if (!s) {
    return (
      <InfoCard id="finance" title="재무" verdict={`${stockName}의 재무제표를 지금은 불러오지 못했어요.`}>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="min-h-12 self-start rounded-xl bg-surface-2 px-5 font-semibold hover:bg-surface-3 disabled:opacity-60"
        >
          {refreshing ? "다시 확인하는 중" : "다시 확인"}
        </button>
      </InfoCard>
    );
  }

  const sig = SIGNAL[s.signal_level];
  const m = s.metrics;
  const bal = s.balanceComposition ?? null;

  return (
    <InfoCard
      id="finance"
      title="재무"
      verdict={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={sig.tone} icon={sig.icon} className="px-3 py-1 text-base">
            {sig.label}
          </Badge>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-sm font-semibold">{FS_DIV_LABEL[s.fs_div]} 기준</span>
        </div>
      }
    >
      <ul className="space-y-1 text-base leading-relaxed">
        {s.signal_reasons.map((r) => (
          <li key={r} className="flex gap-2">
            <span aria-hidden className="text-muted">
              •
            </span>
            <span>{r}</span>
          </li>
        ))}
      </ul>

      <div className="rounded-xl bg-surface-2 px-4 py-3">
        <div className="mb-1 flex items-center gap-2">
          <Sparkles className="size-4 text-muted" aria-hidden />
          <p className="font-bold">쉽게 풀어보면</p>
          <SourceTag ai={s.ai_generated} />
        </div>
        {s.ai_two_lines.map((l, i) => (
          <p key={i} className="text-base leading-relaxed">
            {l}
          </p>
        ))}
      </div>
      <AutoRetryNote state={autoRetry} busy={refreshing} />

      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
        <Stat
          label="부채비율"
          value={m.is_financial_company ? "—" : formatPercent(m.debt_ratio, false)}
          sub={debtLabel(m.debt_ratio, m.is_financial_company)}
        />
        <Stat label="자본총계" value={krw(m.latest_equity)} tone={m.latest_equity !== null && m.latest_equity < 0 ? "down" : undefined} sub={m.balance_period ?? undefined} />
        <Stat label="현금성자산" value={krw(m.latest_cash)} />
      </div>

      {bal && (
        <div className="flex flex-col gap-1.5">
          <p className="text-base font-semibold">
            회사 전체 자산 {krw(bal.totalAssets)}원 = 자본 + 부채
            {bal.period ? <span className="font-normal text-muted"> ({bal.period})</span> : null}
          </p>
          <StackBar equityPct={bal.equityRatioPct} liabilityPct={bal.liabilityRatioPct} impaired={bal.isCapitalImpaired} />
        </div>
      )}

      <Expand label="재무상태표 자세히 보기">
        <div className="flex flex-col gap-3">
          <BalanceTable s={s} />
          {s.latest_report && (
            <a
              href={s.latest_report.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-center font-semibold text-on-primary hover:opacity-90"
            >
              DART 원문 보기 · {s.latest_report.report_nm}
              <ExternalLink className="size-4 shrink-0" aria-hidden />
              <span className="sr-only">(새 창)</span>
            </a>
          )}
        </div>
      </Expand>

    </InfoCard>
  );
}
