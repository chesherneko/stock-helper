import { OSC_COLORS } from "@/lib/analysis/chartColors";

/**
 * [도움말] 스토캐스틱·RSI 설명 그림 (실제 시세 아님).
 * 그림 파일 대신 SVG 로 그려서 글자·선 색이 라이트/다크 테마를 그대로 따라갑니다.
 */

const W = 640;
const H = 280;
const X0 = 48;
const X1 = 604;
const Y_TOP = 24;
const Y_BOTTOM = 244;
const y = (v: number) => Y_TOP + ((100 - v) / 100) * (Y_BOTTOM - Y_TOP);

// 설명용 값: 내려가 과매도 → 반등 → 올라가 과매수 → 꺾임
const STOCH_K = [62, 52, 41, 30, 21, 13, 9, 8, 13, 24, 36, 48, 58, 67, 75, 83, 89, 92, 90, 82, 71, 60, 52];
const RSI_V = [55, 49, 43, 37, 31, 26, 23, 24, 29, 34, 40, 46, 52, 57, 62, 67, 72, 76, 77, 73, 67, 61, 57];

function smooth(v: number[], n: number): number[] {
  return v.map((_, i) => {
    const s = v.slice(Math.max(0, i - n + 1), i + 1);
    return s.reduce((a, b) => a + b, 0) / s.length;
  });
}

const xs = (len: number) => (i: number) => X0 + (i / (len - 1)) * (X1 - X0);
const path = (v: number[]) => {
  const x = xs(v.length);
  return v.map((val, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(" ");
};

/** %K 가 %D 를 넘는 첫 지점 (dir 1 = 위로, -1 = 아래로), from 이후 */
function crossAt(k: number[], d: number[], dir: 1 | -1, from = 1): number {
  for (let i = Math.max(1, from); i < k.length; i++) {
    if (dir * (k[i - 1] - d[i - 1]) <= 0 && dir * (k[i] - d[i]) > 0) return i;
  }
  return -1;
}

function lineCross(v: number[], level: number, dir: 1 | -1, from = 1): number {
  for (let i = Math.max(1, from); i < v.length; i++) {
    if (dir === 1 ? v[i - 1] < level && v[i] >= level : v[i - 1] >= level && v[i] < level) return i;
  }
  return -1;
}

function Callout({ cx, cy, tone, text, below }: { cx: number; cy: number; tone: "up" | "down"; text: string; below?: boolean }) {
  const ty = below ? cy + 36 : cy - 20;
  // 오른쪽 끝 가까이면 글자를 왼쪽으로 붙여 그림 밖으로 나가지 않게
  const nearRight = cx > X1 - 160;
  return (
    <g>
      <circle cx={cx} cy={cy} r={9} className={tone === "up" ? "fill-up/15 stroke-up" : "fill-down/15 stroke-down"} strokeWidth={2.5} />
      <text
        x={nearRight ? cx + 14 : cx}
        y={ty}
        textAnchor={nearRight ? "end" : "middle"}
        strokeWidth={5}
        strokeLinejoin="round"
        style={{ paintOrder: "stroke" }}
        className={`${tone === "up" ? "fill-up" : "fill-down"} stroke-surface text-[21px] font-bold`}
      >
        {text}
      </text>
    </g>
  );
}

function Frame({ guides, children, title }: { guides: { v: number; tone: "up" | "down" | "mid"; label: string }[]; title: string; children: React.ReactNode }) {
  const hi = guides[0].v;
  const lo = guides[guides.length - 1].v;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="block h-auto w-full">
      <rect x={X0} y={y(100)} width={X1 - X0} height={y(hi) - y(100)} className="fill-up/10" />
      <rect x={X0} y={y(lo)} width={X1 - X0} height={y(0) - y(lo)} className="fill-down/10" />
      <rect x={X0} y={y(100)} width={X1 - X0} height={y(0) - y(100)} className="fill-none stroke-line" strokeWidth={1.5} />
      {guides.map((g) => (
        <g key={g.v}>
          <line
            x1={X0}
            x2={X1}
            y1={y(g.v)}
            y2={y(g.v)}
            strokeDasharray="6 5"
            strokeWidth={1.5}
            className={g.tone === "up" ? "stroke-up" : g.tone === "down" ? "stroke-down" : "stroke-muted"}
          />
          <text x={X0 - 8} y={y(g.v) + 5} textAnchor="end" className="fill-muted text-[18px] font-semibold">
            {g.v}
          </text>
        </g>
      ))}
      <text x={X0 + 8} y={y(100) + 22} className="fill-up text-[18px] font-semibold">
        과매수 (많이 오름)
      </text>
      <text x={X0 + 8} y={y(0) - 8} className="fill-down text-[18px] font-semibold">
        과매도 (많이 내림)
      </text>
      {children}
      <text x={X0} y={H - 8} className="fill-muted text-[16px]">
        ← 과거
      </text>
      <text x={X1} y={H - 8} textAnchor="end" className="fill-muted text-[16px]">
        최근 →
      </text>
    </svg>
  );
}

export function StochFigure() {
  const k = STOCH_K;
  const d = smooth(k, 3);
  const x = xs(k.length);
  const gi = crossAt(k, d, 1);
  const di = crossAt(k, d, -1, gi + 1);
  return (
    <Frame
      title="스토캐스틱 슬로우 예시: 20 아래에서 골든크로스, 80 위에서 데드크로스"
      guides={[
        { v: 80, tone: "up", label: "과매수" },
        { v: 20, tone: "down", label: "과매도" },
      ]}
    >
      <path d={path(d)} fill="none" stroke={OSC_COLORS.stochD} strokeWidth={2.5} strokeDasharray="7 5" />
      <path d={path(k)} fill="none" stroke={OSC_COLORS.stochK} strokeWidth={3} />
      {gi > 0 && <Callout cx={x(gi)} cy={y(k[gi])} tone="up" text="골든크로스 → 반등 신호" below />}
      {di > 0 && <Callout cx={x(di)} cy={y(k[di])} tone="down" text="데드크로스 → 주의" />}
    </Frame>
  );
}

export function RsiFigure() {
  const v = RSI_V;
  const x = xs(v.length);
  const up30 = lineCross(v, 30, 1);
  const up70 = lineCross(v, 70, 1);
  const dn70 = lineCross(v, 70, -1, up70 + 1);
  return (
    <Frame
      title="RSI 예시: 30 상향 돌파 반등 신호, 70 돌파 과열, 70 이탈 주의"
      guides={[
        { v: 70, tone: "up", label: "과매수" },
        { v: 50, tone: "mid", label: "중립" },
        { v: 30, tone: "down", label: "과매도" },
      ]}
    >
      <path d={path(v)} fill="none" stroke={OSC_COLORS.rsi} strokeWidth={3} />
      {up30 > 0 && <Callout cx={x(up30)} cy={y(30)} tone="up" text="30 돌파 → 반등 신호" below />}
      {up70 > 0 && <Callout cx={x(up70)} cy={y(70)} tone="up" text="70 돌파 → 과열 주의" />}
      {dn70 > 0 && <Callout cx={x(dn70)} cy={y(70)} tone="down" text="70 이탈 → 차익실현 주의" below />}
    </Frame>
  );
}
