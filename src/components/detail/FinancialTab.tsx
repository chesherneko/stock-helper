"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ExternalLink, Sparkles } from "lucide-react";
import {
  FS_DIV_LABEL,
  type FinancialPeriodRow,
  type FinancialResponse,
  type FinancialSummary,
  type SignalLevel,
  type StockSearchItem,
} from "@/types";
import { api } from "@/lib/client/api";
import { useStockResource } from "@/lib/client/useStockResource";
import { formatEok, formatKrwShort, formatPercent } from "@/lib/format/money";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { AutoRetryNote, ErrorBox, NoticeList, RefreshRow, SectionTitle, SourceTag } from "./DetailCommon";
import { useAutoRetry } from "@/lib/client/useAutoRetry";

const SIGNAL: Record<SignalLevel, { tone: BadgeTone; icon: string; label: string }> = {
  GREEN: { tone: "good", icon: "🟢", label: "재무 안정" },
  YELLOW: { tone: "neutral", icon: "🟡", label: "실적 부진" },
  RED: { tone: "danger", icon: "🔴", label: "상폐·자금난 주의" },
};

const fetchFinancials = (code: string, force: boolean, signal: AbortSignal) =>
  api.getFinancials(code, force, signal);

/** 음수(적자·감소)는 파랑 + 마이너스 기호로 분명하게 */
function negClass(v: number | null | undefined): string {
  return v !== null && v !== undefined && v < 0 ? "text-down" : "";
}

function debtLabel(ratio: number | null, financial: boolean): string {
  if (financial) return "금융업은 기준 제외";
  if (ratio === null) return "계산 불가";
  if (ratio <= 100) return "안정";
  if (ratio <= 200) return "보통";
  if (ratio <= 300) return "높음";
  return "매우 높음";
}

function MetricCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line p-4">
      <p className="text-sm font-semibold text-muted">{title}</p>
      {children}
    </div>
  );
}

function ProfitWord({ loss }: { loss: boolean | null }) {
  if (loss === null) return <span className="text-muted">자료 없음</span>;
  return loss ? <span className="font-bold text-down">적자</span> : <span className="font-bold">흑자</span>;
}

function Cards({ s }: { s: FinancialSummary }) {
  const m = s.metrics;
  const latestA = s.annual.at(-1);
  return (
    <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
      <MetricCard title="매출·영업이익 추세">
        <p className="text-xl font-bold tabular-nums">{formatKrwShort(latestA?.revenue)}</p>
        <p className="text-[0.9375rem] text-muted">
          {latestA?.label ?? "최근"} 매출{" "}
          <span className={`font-semibold tabular-nums ${negClass(m.revenue_yoy)}`}>
            {m.revenue_yoy !== null ? `(${formatPercent(m.revenue_yoy)})` : ""}
          </span>
        </p>
        <ul className="mt-1 space-y-0.5 text-[0.9375rem]">
          {s.annual.map((r) => (
            <li key={r.period} className="flex justify-between gap-2">
              <span className="text-muted">{r.label} 영업이익</span>
              <span className={`font-semibold tabular-nums ${negClass(r.operating_income)}`}>
                {formatKrwShort(r.operating_income)}
              </span>
            </li>
          ))}
        </ul>
      </MetricCard>

      <MetricCard title="부채비율">
        <p className="text-xl font-bold tabular-nums">
          {m.is_financial_company ? "-" : formatPercent(m.debt_ratio, false)}
        </p>
        <p className="text-[0.9375rem] text-muted">
          {debtLabel(m.debt_ratio, m.is_financial_company)}
          {m.debt_ratio_period && !m.is_financial_company ? ` · ${m.debt_ratio_period} 기준` : ""}
        </p>
        {!m.is_financial_company && m.debt_ratio !== null && (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-ink/70" style={{ width: `${Math.min(100, m.debt_ratio / 4)}%` }} />
          </div>
        )}
        <p className="mt-1 text-sm text-muted">빚 ÷ 내 돈(자본). 200%를 넘으면 부담이 큰 편이에요.</p>
      </MetricCard>

      <MetricCard title="자본 / 현금성자산">
        <div className="flex justify-between gap-2 text-[0.9375rem]">
          <span className="text-muted">자본총계</span>
          <span className={`font-bold tabular-nums ${negClass(m.latest_equity)}`}>{formatKrwShort(m.latest_equity)}</span>
        </div>
        <div className="flex justify-between gap-2 text-[0.9375rem]">
          <span className="text-muted">현금성자산</span>
          <span className="font-bold tabular-nums">{formatKrwShort(m.latest_cash)}</span>
        </div>
        <p className="mt-1 text-sm text-muted">
          {m.capital_impairment ? "자본이 0 이하예요 (자본잠식 징후)" : `${m.balance_period ?? "최근"} 기준`}
        </p>
      </MetricCard>

      <MetricCard title="적자 여부">
        <div className="flex justify-between gap-2 text-[0.9375rem]">
          <span className="text-muted">최근 연간</span>
          <ProfitWord loss={m.latest_annual_operating_loss} />
        </div>
        <div className="flex justify-between gap-2 text-[0.9375rem]">
          <span className="text-muted">최근 분기</span>
          <ProfitWord loss={m.latest_quarter_operating_loss} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {m.consecutive_operating_loss_years > 0
            ? `${m.consecutive_operating_loss_years}년 연속 영업적자`
            : "영업이익 기준"}
        </p>
      </MetricCard>
    </div>
  );
}

type RowDef = { key: keyof FinancialPeriodRow; label: string };
const IS_ROWS: RowDef[] = [
  { key: "revenue", label: "매출액" },
  { key: "operating_income", label: "영업이익" },
  { key: "net_income", label: "당기순이익" },
];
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

function StatementTable({ s }: { s: FinancialSummary }) {
  const cols = [...s.annual, ...s.quarterly];
  const group = (title: string, rows: RowDef[]) => (
    <>
      <tr>
        <th colSpan={cols.length + 1} scope="colgroup" className="bg-surface-2 px-3 py-2 text-left text-sm font-bold">
          {title}
        </th>
      </tr>
      {rows.map((row) => (
        <tr key={row.key} className="border-t border-line">
          <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-semibold text-muted">
            {row.label}
          </th>
          {cols.map((c) => {
            const v = c[row.key] as number | null;
            return (
              <td key={c.period} className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${negClass(v)}`}>
                {formatEok(v)}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );

  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[480px] text-[0.9375rem]">
        <caption className="px-3 pt-3 text-left text-sm text-muted">
          단위: 억원 · {FS_DIV_LABEL[s.fs_div]} · 분기 손익은 3개월 금액 · 파란색·마이너스는 적자(감소)
        </caption>
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2.5 text-left text-sm font-semibold text-muted">
              항목
            </th>
            {cols.map((c) => (
              <th key={c.period} scope="col" className="whitespace-nowrap px-3 py-2.5 text-right text-sm font-bold">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {group("손익계산서", IS_ROWS)}
          {group("재무상태표", BS_ROWS)}
          {!s.metrics.is_financial_company && (
            <tr className="border-t border-line">
              <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-semibold text-muted">
                부채비율(%)
              </th>
              {cols.map((c) => (
                <td key={c.period} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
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

export function FinancialTab({ stock }: { stock: StockSearchItem }) {
  const { data, error, loading, refreshing, refresh, retry, reload } = useStockResource<FinancialResponse>(
    stock.stock_code,
    fetchFinancials,
  );
  const autoRetry = useAutoRetry(!!data?.summary?.ai_retry, reload, stock.stock_code);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  if (loading) {
    return (
      <div className="flex flex-col gap-5" aria-busy="true">
        <p className="text-[0.9375rem] text-muted">DART 재무제표를 확인하고 있어요…</p>
        <div className="grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border border-line p-4">
              <div className="skeleton mb-2 h-4 w-16" />
              <div className="skeleton h-6 w-24" />
            </div>
          ))}
        </div>
        <SkeletonLines rows={2} />
      </div>
    );
  }
  if (error || !data) return <ErrorBox message={error ?? "재무 정보를 불러오지 못했어요."} onRetry={retry} />;

  const s = data.summary;
  if (!s) {
    return (
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-line p-5">
          <p className="mb-1 text-lg font-bold">재무 신호등을 만들 수 없어요</p>
          <p className="text-base text-muted">{stock.stock_name}의 재무제표를 지금은 불러오지 못했어요.</p>
        </div>
        <NoticeList notices={data.notices} />
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="min-h-12 self-start rounded-xl bg-surface-2 px-5 font-semibold hover:bg-surface-3 disabled:opacity-60"
        >
          {refreshing ? "다시 확인하는 중" : "다시 확인"}
        </button>
      </div>
    );
  }

  const sig = SIGNAL[s.signal_level];

  return (
    <div className="flex flex-col gap-5">
      {/* 1단계: 신호등 + 조회 기준 */}
      <section className="rounded-2xl border border-line p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge tone={sig.tone} icon={sig.icon} className="px-3 py-1 text-base">
            {sig.label}
          </Badge>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-sm font-semibold">
            {FS_DIV_LABEL[s.fs_div]} 기준
          </span>
        </div>
        <ul className="mb-4 space-y-1 text-base leading-relaxed">
          {s.signal_reasons.map((r) => (
            <li key={r} className="flex gap-2">
              <span aria-hidden className="text-muted">
                •
              </span>
              <span>{r}</span>
            </li>
          ))}
        </ul>
        <RefreshRow generatedAt={s.generated_at} cached={data.cached} refreshing={refreshing} onRefresh={refresh} />
      </section>

      <Cards s={s} />

      {/* Gemini 2줄 풀이 */}
      <section className="rounded-2xl bg-surface-2 p-5">
        <div className="mb-2 flex items-center gap-2">
          <Sparkles className="size-4 text-muted" aria-hidden />
          <h3 className="font-bold">쉽게 풀어보면</h3>
          <SourceTag ai={s.ai_generated} />
        </div>
        <div className="space-y-1 text-base leading-relaxed">
          {s.ai_two_lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      </section>

      <AutoRetryNote state={autoRetry} busy={refreshing} />
      <NoticeList notices={data.notices} />

      {/* 2단계: 펼쳐보기 */}
      <section>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-12 w-full items-center justify-between rounded-2xl border border-line px-5 text-base font-semibold hover:bg-surface-2"
        >
          재무제표 자세히 보기
          <ChevronDown className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {open && (
          <div id={panelId} className="mt-3 flex flex-col gap-3">
            <SectionTitle>최근 3개년 + 최근 분기</SectionTitle>
            <StatementTable s={s} />
            {s.latest_report && (
              <a
                href={s.latest_report.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-on-primary hover:opacity-90"
              >
                DART 원문 보기 · {s.latest_report.report_nm}
                <ExternalLink className="size-4" aria-hidden />
                <span className="sr-only">(새 창)</span>
              </a>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
