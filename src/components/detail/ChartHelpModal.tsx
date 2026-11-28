"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, PlayCircle, X } from "lucide-react";
import type { ChartPreset } from "@/types";
import { CHART_PRESETS } from "@/types";
import { BB_COLORS, DOWN_COLOR, MA_COLORS, UP_COLOR } from "@/lib/analysis/chartColors";
import { MaCrossGuide } from "./MaCrossGuide";

/**
 * [차트 분석] 기법 도움말 팝업.
 * 그림은 실제 시세가 아닌 설명용 SVG 이고, 문장은 짧고 쉽게 씁니다.
 */
type HelpKey = Exclude<ChartPreset, "none">;

// ─────────────────────────────────────────────────────────────
// 그림 도우미: 가격 0~100 → SVG y (위가 높은 가격)
// ─────────────────────────────────────────────────────────────
const H = 120;
const y = (price: number) => H - 10 - price;

function Candle({ x, o, c, h, l, w = 10 }: { x: number; o: number; c: number; h: number; l: number; w?: number }) {
  const color = c > o ? UP_COLOR : c < o ? DOWN_COLOR : "#6B7280";
  const top = y(Math.max(o, c));
  const body = Math.max(1.5, Math.abs(c - o));
  return (
    <g>
      <line x1={x} x2={x} y1={y(h)} y2={y(l)} stroke={color} strokeWidth={1.5} />
      <rect x={x - w / 2} y={top} width={w} height={body} rx={1.5} fill={color} />
    </g>
  );
}

function Polyline({ pts, color, width = 2.5, dash }: { pts: [number, number][]; color: string; width?: number; dash?: string }) {
  return (
    <polyline
      points={pts.map(([px, pv]) => `${px},${y(pv)}`).join(" ")}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeDasharray={dash}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  );
}

function Label({ x, v, children, color, anchor = "middle" }: { x: number; v: number; children: string; color?: string; anchor?: "start" | "middle" | "end" }) {
  return (
    <text x={x} y={y(v)} textAnchor={anchor} fontSize={9} fontWeight={700} fill={color ?? "currentColor"}>
      {children}
    </text>
  );
}

function Figure({ caption, children, viewBox = `0 0 300 ${H}` }: { caption: string; children: ReactNode; viewBox?: string }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-surface">
      <svg viewBox={viewBox} className="block h-auto w-full text-ink" role="img" aria-label={caption}>
        {children}
      </svg>
      <figcaption className="border-t border-line bg-surface-2 px-4 py-2 text-[0.9375rem] text-muted">{caption}</figcaption>
    </figure>
  );
}

// ─────────────────────────────────────────────────────────────
// 기법별 그림
// ─────────────────────────────────────────────────────────────

/** 내렸다가 오르며 5일선이 20일선을 뚫는 모습 (교차 지점은 계산해서 표시) */
function MaCrossFigure() {
  const closes = [84, 80, 74, 67, 60, 53, 46, 40, 36, 35, 39, 46, 54, 62, 70, 77, 82, 84, 81, 74, 66, 58];
  const X = (i: number) => 14 + i * 13.2;
  const candles = closes.map((c, i) => {
    const o = i === 0 ? c + 4 : closes[i - 1];
    return { x: X(i), o, c, h: Math.max(o, c) + 3, l: Math.min(o, c) - 3 };
  });
  const avg = (n: number) =>
    closes.map((_, i) => {
      const slice = closes.slice(Math.max(0, i - n + 1), i + 1);
      return slice.reduce((sum, v) => sum + v, 0) / slice.length;
    });
  const short = avg(2);
  const long = avg(7);
  const crosses: { i: number; up: boolean }[] = [];
  for (let i = 1; i < closes.length; i++) {
    const before = short[i - 1] - long[i - 1];
    const after = short[i] - long[i];
    if (before <= 0 && after > 0) crosses.push({ i, up: true });
    if (before >= 0 && after < 0) crosses.push({ i, up: false });
  }
  return (
    <Figure caption="주황 = 짧은 평균선(5일), 초록 = 긴 평균선(20일)">
      {candles.map((k, i) => (
        <Candle key={i} {...k} w={8} />
      ))}
      <Polyline pts={long.map((v, i) => [X(i), v])} color={MA_COLORS[20]} width={3} />
      <Polyline pts={short.map((v, i) => [X(i), v])} color={MA_COLORS[5]} width={3} />
      {crosses.map(({ i, up }) => {
        const cx = X(i);
        const v = long[i];
        return up ? (
          <g key={i}>
            <polygon points={`${cx},${y(v - 9)} ${cx - 6},${y(v - 17)} ${cx + 6},${y(v - 17)}`} fill={UP_COLOR} />
            <Label x={cx} v={v - 27} color={UP_COLOR}>골든크로스</Label>
          </g>
        ) : (
          <g key={i}>
            <polygon points={`${cx},${y(v + 9)} ${cx - 6},${y(v + 17)} ${cx + 6},${y(v + 17)}`} fill={DOWN_COLOR} />
            <Label x={cx} v={v + 21} color={DOWN_COLOR}>데드크로스</Label>
          </g>
        );
      })}
    </Figure>
  );
}

function MaOrderFigure() {
  const order = [5, 20, 60, 120] as const;
  const lines = (up: boolean, x0: number) =>
    order.map((p, i) => {
      const gap = i * 11;
      const pts: [number, number][] = up
        ? [[x0, 22 - gap * 0.4], [x0 + 120, 85 - gap]]
        : [[x0, 85 - gap * 0.4 - 30 + gap * 0.8], [x0 + 120, 20 + gap]];
      return <Polyline key={p} pts={pts} color={MA_COLORS[p]} width={3} />;
    });
  return (
    <Figure caption="왼쪽 정배열: 위에서부터 5·20·60·120일선 / 오른쪽 역배열: 반대 순서">
      {lines(true, 12)}
      <Label x={72} v={100} color={UP_COLOR}>정배열 (오르는 중)</Label>
      {lines(false, 168)}
      <Label x={228} v={100} color={DOWN_COLOR}>역배열 (내리는 중)</Label>
      {order.map((p, i) => (
        <text key={p} x={136} y={y(85 - i * 11) + 3} fontSize={8} fill={MA_COLORS[p]} fontWeight={700}>
          {p}
        </text>
      ))}
    </Figure>
  );
}

function SrFigure() {
  const path: [number, number][] = [
    [10, 30], [35, 55], [55, 78], [75, 50], [95, 32], [115, 60], [140, 79], [160, 55], [180, 31], [200, 52], [215, 66],
  ];
  const bars = [8, 14, 30, 22, 12, 9, 18, 26, 16, 6];
  return (
    <Figure caption="빨간 점선 = 저항선, 파란 점선 = 지지선, 오른쪽 회색·주황 막대 = 매물대">
      <line x1={5} x2={232} y1={y(78)} y2={y(78)} stroke={UP_COLOR} strokeWidth={2} strokeDasharray="6 4" />
      <line x1={5} x2={232} y1={y(31)} y2={y(31)} stroke={DOWN_COLOR} strokeWidth={2} strokeDasharray="6 4" />
      <Polyline pts={path} color="currentColor" width={2.5} />
      {[[55, 78], [140, 79]].map(([px, pv]) => (
        <circle key={px} cx={px} cy={y(pv)} r={4.5} fill="none" stroke={UP_COLOR} strokeWidth={2} />
      ))}
      {[[95, 32], [180, 31]].map(([px, pv]) => (
        <circle key={px} cx={px} cy={y(pv)} r={4.5} fill="none" stroke={DOWN_COLOR} strokeWidth={2} />
      ))}
      <Label x={8} v={92} color={UP_COLOR} anchor="start">저항선: 여기서 자꾸 막혀요</Label>
      <Label x={8} v={13} color={DOWN_COLOR} anchor="start">지지선: 여기서 자꾸 버텨요</Label>
      {bars.map((b, i) => (
        <rect
          key={i}
          x={295 - b * 1.9}
          y={y(14 + i * 8.4 + 7)}
          width={b * 1.9}
          height={6.5}
          rx={1.5}
          fill={b === Math.max(...bars) ? "rgba(245,158,11,0.75)" : "rgba(107,118,132,0.35)"}
        />
      ))}
      <Label x={265} v={97} anchor="middle">매물대</Label>
    </Figure>
  );
}

function BbFigure() {
  const mid: [number, number][] = Array.from({ length: 12 }, (_, i) => [12 + i * 24, 45 + Math.sin(i / 2) * 10 + i * 1.2]);
  const width = [16, 15, 13, 10, 8, 7, 7, 9, 14, 18, 20, 20];
  const upper = mid.map(([px, v], i) => [px, v + width[i]] as [number, number]);
  const lower = mid.map(([px, v], i) => [px, v - width[i]] as [number, number]);
  const price: [number, number][] = mid.map(([px, v], i) => [px, v + [3, -8, -17, -6, 2, 1, -2, 5, 16, 25, 15, 8][i]]);
  return (
    <Figure caption="보라 = 위·아래 띠, 주황 점선 = 가운데(20일 평균), 검은 선 = 주가">
      <polygon
        points={[...upper, ...[...lower].reverse()].map(([px, v]) => `${px},${y(v)}`).join(" ")}
        fill={BB_COLORS.band}
        fillOpacity={0.1}
      />
      <Polyline pts={upper} color={BB_COLORS.band} width={2} />
      <Polyline pts={lower} color={BB_COLORS.band} width={2} />
      <Polyline pts={mid} color={BB_COLORS.middle} width={1.5} dash="4 3" />
      <Polyline pts={price} color="currentColor" width={2.5} />
      <circle cx={price[9][0]} cy={y(price[9][1])} r={4.5} fill="none" stroke={UP_COLOR} strokeWidth={2} />
      <Label x={price[9][0]} v={price[9][1] + 9} color={UP_COLOR}>상단 돌파</Label>
      <circle cx={price[2][0]} cy={y(price[2][1])} r={4.5} fill="none" stroke={DOWN_COLOR} strokeWidth={2} />
      <Label x={price[2][0] + 4} v={price[2][1] - 15} color={DOWN_COLOR}>하단 이탈</Label>
      <Label x={132} v={78} anchor="middle">띠가 좁아짐</Label>
    </Figure>
  );
}

function CandleAnatomyFigure() {
  return (
    <Figure caption="빨강 = 시작보다 올라서 끝난 날(양봉), 파랑 = 내려서 끝난 날(음봉)" viewBox={`0 0 300 ${H}`}>
      <Candle x={90} o={30} c={75} h={88} l={18} w={26} />
      <Label x={128} v={86} anchor="start">가장 높았던 값(고가)</Label>
      <Label x={128} v={73} anchor="start">끝난 값(종가)</Label>
      <Label x={128} v={30} anchor="start">시작한 값(시가)</Label>
      <Label x={128} v={16} anchor="start">가장 낮았던 값(저가)</Label>
      {[88, 75, 30, 18].map((v) => (
        <line key={v} x1={106} x2={124} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="2 2" />
      ))}
      <Label x={48} v={52} anchor="end">몸통</Label>
      <Label x={48} v={84} anchor="end">꼬리</Label>
      <Candle x={250} o={75} c={30} h={88} l={18} w={26} />
      <Label x={250} v={100} color={DOWN_COLOR}>음봉</Label>
      <Label x={90} v={100} color={UP_COLOR}>양봉</Label>
    </Figure>
  );
}

function PatternCard({ title, tone, children, desc }: { title: string; tone: "up" | "down"; children: ReactNode; desc: string }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-line">
      <svg viewBox="0 0 140 110" className="block h-auto w-full bg-surface text-ink" role="img" aria-label={title}>
        {children}
      </svg>
      <div className="border-t border-line bg-surface-2 px-3 py-2.5">
        <p className={`text-[1.0625rem] font-bold ${tone === "up" ? "text-up" : "text-down"}`}>{title}</p>
        <p className="mt-0.5 text-[0.9375rem] leading-snug">{desc}</p>
      </div>
    </div>
  );
}

const yy = (v: number) => 100 - v; // 패턴 카드용 (높이 110)
function MiniCandle({ x, o, c, h, l, w = 14 }: { x: number; o: number; c: number; h: number; l: number; w?: number }) {
  const color = c > o ? UP_COLOR : DOWN_COLOR;
  return (
    <g>
      <line x1={x} x2={x} y1={yy(h)} y2={yy(l)} stroke={color} strokeWidth={2} />
      <rect x={x - w / 2} y={yy(Math.max(o, c))} width={w} height={Math.max(2, Math.abs(c - o))} rx={2} fill={color} />
    </g>
  );
}

function CandlePatternsFigure() {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <PatternCard title="망치형" tone="up" desc="내리던 중 아래로 긴 꼬리. 많이 빠졌다가 다시 올라왔어요.">
        <MiniCandle x={25} o={85} c={72} h={88} l={68} />
        <MiniCandle x={50} o={72} c={58} h={75} l={54} />
        <MiniCandle x={75} o={58} c={46} h={61} l={42} />
        <MiniCandle x={105} o={40} c={47} h={49} l={8} />
        <text x={105} y={yy(-4)} fontSize={9} fontWeight={700} textAnchor="middle" fill={UP_COLOR}>
          긴 아래 꼬리
        </text>
      </PatternCard>
      <PatternCard title="장대양봉" tone="up" desc="몸통이 5% 넘게 긴 빨간 봉, 거래량도 평소의 1.5배 이상.">
        <MiniCandle x={25} o={38} c={45} h={48} l={35} />
        <MiniCandle x={50} o={45} c={39} h={47} l={36} />
        <MiniCandle x={85} o={38} c={90} h={94} l={35} w={20} />
        {[12, 10, 11, 40].map((v, i) => (
          <rect key={i} x={[19, 44, 69, 75][i] + (i === 3 ? 0 : 0)} y={110 - v * 0.25 - 2} width={i === 3 ? 20 : 12} height={v * 0.25} fill="#9aa3b0" />
        ))}
      </PatternCard>
      <PatternCard title="상승 장악형" tone="up" desc="어제 파란 봉을 오늘 빨간 봉이 통째로 덮었어요.">
        <MiniCandle x={50} o={60} c={42} h={64} l={38} />
        <MiniCandle x={85} o={38} c={70} h={74} l={34} w={20} />
      </PatternCard>
      <PatternCard title="하락 장악형" tone="down" desc="어제 빨간 봉을 오늘 파란 봉이 통째로 덮었어요.">
        <MiniCandle x={50} o={42} c={60} h={64} l={38} />
        <MiniCandle x={85} o={70} c={36} h={74} l={32} w={20} />
      </PatternCard>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 내용
// ─────────────────────────────────────────────────────────────

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3 text-[1.0625rem] leading-relaxed">
          <span aria-hidden className="mt-[0.6rem] size-2 shrink-0 rounded-full bg-ink/60" />
          <span className="break-keep">{t}</span>
        </li>
      ))}
    </ul>
  );
}

function Caution({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-base leading-relaxed text-amber-900 break-keep dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
      <strong className="font-bold">주의 </strong>
      {children}
    </p>
  );
}

function Lead({ children }: { children: ReactNode }) {
  return <p className="text-xl font-bold leading-snug tracking-tight break-keep">{children}</p>;
}

const B = ({ children, c }: { children: ReactNode; c?: "up" | "down" }) => (
  <strong className={`font-bold ${c === "up" ? "text-up" : c === "down" ? "text-down" : ""}`}>{children}</strong>
);

const CONTENT: Record<HelpKey, ReactNode> = {
  ma: (
    <>
      <Lead>며칠 동안의 평균 가격을 이어 그린 선이에요.</Lead>
      <Points
        items={[
          <>
            <B>5일선</B>은 최근 1주, <B>20일선</B>은 약 한 달, <B>60일선</B>은 석 달, <B>120일선</B>은 여섯 달 평균이에요.
          </>,
          "주가가 선 위에 있으면 평균보다 비싸게, 아래면 싸게 거래되는 중이에요.",
        ]}
      />
      <MaCrossFigure />
      <Points
        items={[
          <>
            짧은 선이 긴 선을 <B c="up">아래에서 위로</B> 뚫으면 <B c="up">골든크로스</B>예요. 오르는 힘이 생겼다는 신호로 봐요.
          </>,
          <>
            <B c="down">위에서 아래로</B> 뚫으면 <B c="down">데드크로스</B>예요. 힘이 약해졌다는 신호로 봐요.
          </>,
        ]}
      />
      <MaOrderFigure />
      <Points
        items={[
          <>
            <B c="up">정배열</B>: 위에서부터 5·20·60·120일선 순서. 꾸준히 오르는 중이에요.
          </>,
          <>
            <B c="down">역배열</B>: 순서가 반대. 꾸준히 내리는 중이에요.
          </>,
          <>
            <B>혼조</B>: 선이 섞여 있어요. 방향이 아직 정해지지 않았어요.
          </>,
        ]}
      />
      <Caution>평균선은 지난 가격으로 만들어서 늘 조금 늦게 따라와요. 신호가 나와도 이미 많이 움직인 뒤일 수 있어요.</Caution>
    </>
  ),
  sr: (
    <>
      <Lead>주가가 자꾸 멈추거나 되돌아온 가격에 가로선을 그은 거예요.</Lead>
      <SrFigure />
      <Points
        items={[
          <>
            <B c="up">저항선</B>: 올라가다가 여러 번 막힌 가격이에요. 이 선을 뚫고 올라가면 더 오를 수도 있어요.
          </>,
          <>
            <B c="down">지지선</B>: 내려가다가 여러 번 버틴 가격이에요. 이 선이 깨지면 더 내릴 수도 있어요.
          </>,
          <>
            <B>1차</B>는 지금 가격에서 가장 가까운 선, <B>2차</B>는 그다음 선이에요. 괄호 안 %는 지금 가격에서 얼마나 떨어져 있는지예요.
          </>,
          <>
            <B>매물대</B>: 차트 오른쪽 가로 막대예요. 막대가 길수록 그 가격에서 많이 사고팔았어요. <B>주황 막대</B>가 가장 많이 거래된 가격대예요.
          </>,
          "그 가격에 산 사람이 많아서, 주가가 다시 그 근처에 오면 멈칫하기 쉬워요.",
        ]}
      />
      <Caution>선은 &quot;지금까지 자주 멈춘 곳&quot;일 뿐이에요. 다음에도 꼭 멈춘다는 뜻은 아니에요.</Caution>
    </>
  ),
  bb: (
    <>
      <Lead>주가가 평소에 움직이는 폭을 위아래 띠로 보여줘요.</Lead>
      <BbFigure />
      <Points
        items={[
          "가운데 점선은 20일 평균이에요. 주가는 대부분 위아래 선 사이에서 움직여요.",
          <>
            위 선을 넘으면 <B c="up">상단 돌파</B>. 짧은 기간에 너무 빨리 올랐다는 뜻(단기 과열)이에요.
          </>,
          <>
            아래 선 밑으로 가면 <B c="down">하단 이탈</B>. 너무 빨리 내렸다는 뜻(단기 과매도)이에요.
          </>,
          <>
            <B>밴드폭</B>은 띠의 넓이예요. 띠가 좁아지면 곧 크게 움직일 수 있어요. 다만 위로 갈지 아래로 갈지는 알 수 없어요.
          </>,
        ]}
      />
      <Caution>힘이 아주 셀 때는 위 선을 타고 계속 오르기도 해요. 돌파했다고 바로 내린다는 뜻은 아니에요.</Caution>
    </>
  ),
  candle: (
    <>
      <Lead>하루 동안의 가격을 막대 하나로 그린 게 캔들(봉)이에요.</Lead>
      <CandleAnatomyFigure />
      <Points
        items={[
          "몸통은 시작한 값과 끝난 값 사이, 위아래 가는 선(꼬리)은 그날 가장 높았던 값과 낮았던 값이에요.",
          "차트에서 아래 네 가지 모양을 찾으면 화살표(빨강 ▲, 파랑 ▼)나 동그라미로 표시해 드려요.",
        ]}
      />
      <CandlePatternsFigure />
      <Caution>캔들 모양은 하루 이틀의 모습이에요. 이동평균선이나 지지·저항선과 함께 보세요.</Caution>
    </>
  ),
};

// ─────────────────────────────────────────────────────────────
// 팝업
// ─────────────────────────────────────────────────────────────

export function ChartHelpModal({ open, initial, onClose }: { open: boolean; initial: ChartPreset; onClose: () => void }) {
  const [tab, setTab] = useState<HelpKey>(initial === "none" ? "ma" : initial);
  const [guide, setGuide] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef(false);
  guideRef.current = guide;

  useEffect(() => {
    if (open) setTab(initial === "none" ? "ma" : initial);
    if (!open) setGuide(false);
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (guideRef.current) setGuide(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, [open, onClose]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  if (!open || typeof document === "undefined") return null;

  if (guide) {
    return createPortal(
      <div
        data-guide-scroll
        className="fixed inset-0 z-[60] overflow-y-auto bg-black/45 backdrop-blur-sm"
        onClick={() => setGuide(false)}
      >
        <div className="flex min-h-full items-center justify-center p-2 sm:p-4">
          <MaCrossGuide onClose={() => setGuide(false)} />
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chart-help-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-surface text-ink shadow-pop outline-none sm:rounded-3xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-5 pb-3 pt-4">
          <h2 id="chart-help-title" className="flex-1 text-xl font-bold">
            차트 기법 쉽게 보기
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="설명 닫기"
            className="flex min-h-12 min-w-12 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <div role="tablist" aria-label="기법" className="flex gap-1.5 overflow-x-auto border-b border-line px-4 py-2.5">
          {CHART_PRESETS.map((p) => {
            const on = p.value === tab;
            return (
              <button
                key={p.value}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(p.value)}
                className={`min-h-12 shrink-0 rounded-xl px-3.5 text-[0.9375rem] font-semibold transition-colors ${
                  on ? "bg-primary text-on-primary" : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div ref={bodyRef} role="tabpanel" className="flex flex-col gap-4 overflow-y-auto px-5 py-5 [&>*]:shrink-0">
          {tab === "ma" && (
            <button
              type="button"
              onClick={() => setGuide(true)}
              className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-up/40 bg-up/5 px-4 py-3 text-left hover:bg-up/10"
            >
              <PlayCircle className="size-7 shrink-0 text-up" aria-hidden />
              <span className="flex-1">
                <span className="block text-base font-bold">골든크로스 · 데드크로스 6단계로 보기</span>
                <span className="block text-sm text-muted">움직이는 그림과 퀴즈로 차근차근 알려드려요</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
            </button>
          )}
          {CONTENT[tab]}
          <p className="text-sm text-muted">그림은 설명을 위한 예시이며 실제 시세가 아니에요. 모든 신호는 참고용이에요.</p>
        </div>
        <div className="border-t border-line p-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 w-full rounded-xl bg-surface-2 text-base font-semibold hover:bg-surface-3"
          >
            닫기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
