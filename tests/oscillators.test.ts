import { describe, expect, it } from "vitest";
import {
  RSI,
  STOCH,
  rsi,
  rsiSignals,
  rsiVerdict,
  stochSignals,
  stochVerdict,
  stochasticSlow,
} from "@/lib/analysis/oscillators";
import { analyzePreset, chartFacts } from "@/lib/analysis/chartAnalysis";
import type { LinePoint } from "@/types";
import { bar, dayOf, flatBars } from "./helpers";

const pts = (vals: number[]): LinePoint[] => vals.map((value, i) => ({ time: dayOf(i), value }));

/** 오르내림이 있는 긴 일봉 (평일 구분 없이 하루씩) */
function wavyBars(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const c = 10000 + Math.round(Math.sin(i / 6) * 800 + i * 5);
    return bar(i, c - 30, c + 60, c - 70, c, 1000 + i);
  });
}

describe("스토캐스틱 슬로우", () => {
  it("Fast %K → Slow %K(단순이평) → Slow %D(단순이평) 를 손 계산과 같게 만든다", () => {
    // k=3, slowK=2, d=2 로 줄여서 손 계산
    const bars = [
      bar(0, 10, 12, 8, 10),
      bar(1, 10, 14, 9, 13),
      bar(2, 13, 15, 11, 14), // 최근3: 고 15 저 8 → (14-8)/7 = 85.71
      bar(3, 14, 14, 10, 11), // 고 15 저 9 → (11-9)/6 = 33.33
      bar(4, 11, 12, 6, 7), //  고 15 저 6 → (7-6)/9 = 11.11
    ];
    const st = stochasticSlow(bars, 3, 2, 2);
    // Slow %K: (85.71+33.33)/2 = 59.52, (33.33+11.11)/2 = 22.22
    expect(st.k).toEqual([
      { time: bars[3].time, value: 59.5 },
      { time: bars[4].time, value: 22.2 },
    ]);
    // Slow %D: (59.52+22.22)/2 = 40.87
    expect(st.d).toEqual([{ time: bars[4].time, value: 40.9 }]);
  });

  it("기본 8·2·3 이면 %K 는 9번째 봉, %D 는 11번째 봉부터 값이 있다", () => {
    const bars = wavyBars(30);
    const st = stochasticSlow(bars);
    expect(st.k[0].time).toBe(bars[STOCH.k - 1 + STOCH.slowK - 1].time);
    expect(st.d[0].time).toBe(bars[STOCH.k - 1 + STOCH.slowK - 1 + STOCH.d - 1].time);
    for (const p of [...st.k, ...st.d]) {
      expect(p.value).toBeGreaterThanOrEqual(0);
      expect(p.value).toBeLessThanOrEqual(100);
    }
  });

  it("가격이 전혀 안 움직이면 50", () => {
    const st = stochasticSlow(flatBars(Array(12).fill(100)));
    expect(st.k.every((p) => p.value === 50)).toBe(true);
  });

  it("과매도 근처 골든크로스, 과매수 근처 데드크로스만 신호로 잡는다", () => {
    const k = pts([30, 15, 10, 25, 50, 55, 45, 60, 85, 90, 70]);
    const d = pts([35, 25, 18, 16, 30, 50, 52, 50, 70, 82, 80]);
    const signals = stochSignals({ k, d });
    expect(signals.map((s) => [s.kind, s.time])).toEqual([
      ["STOCH_GOLDEN", dayOf(3)], // 직전 봉 %K 10 (20 이하)
      // dayOf(7) 중간 구간 골든크로스는 빼고
      ["STOCH_DEAD", dayOf(10)], // 직전 봉 %K 90 (80 이상)
    ]);
    expect(signals[1].bars_ago).toBe(0);
  });

  it("해설 문구: 골든크로스 직후 / 과매수 / 중립", () => {
    expect(stochVerdict(24.5, 19.8, [{ time: dayOf(0), kind: "STOCH_GOLDEN", bars_ago: 1 }]).text).toBe(
      "과매도(20) 구간에서 골든크로스 발생, 단기 반등 신호",
    );
    expect(stochVerdict(84.2, 81, []).text).toBe("과매수(80) 구간 진입, 단기 과열 주의");
    expect(stochVerdict(52.1, 48.6, []).text).toBe("중립 구간(20~80)에서 상승 흐름 유지");
    // 오래된 신호는 지금 판단에 쓰지 않음
    expect(stochVerdict(52.1, 48.6, [{ time: dayOf(0), kind: "STOCH_GOLDEN", bars_ago: 10 }]).tone).toBe("up");
  });
});

describe("RSI (와일더)", () => {
  it("첫 값은 단순평균, 이후는 와일더 평활", () => {
    const bars = flatBars([10, 11, 12, 11, 13, 12]);
    // 변화 +1 +1 -1 +2 -1 / period 3
    // 첫 값: 상승 2/3, 하락 1/3 → 66.7
    // 다음: 상승 (2/3·2+2)/3 = 1.111, 하락 (1/3·2)/3 = 0.222 → 83.3
    // 다음: 상승 1.111·2/3 = 0.741, 하락 (0.222·2+1)/3 = 0.481 → 60.6
    expect(rsi(bars, 3)).toEqual([
      { time: bars[3].time, value: 66.7 },
      { time: bars[4].time, value: 83.3 },
      { time: bars[5].time, value: 60.6 },
    ]);
  });

  it("계속 오르면 100, 계속 내리면 0, 변화 없으면 50", () => {
    expect(rsi(flatBars([1, 2, 3, 4, 5]), 3).map((p) => p.value)).toEqual([100, 100]);
    expect(rsi(flatBars([5, 4, 3, 2, 1]), 3).map((p) => p.value)).toEqual([0, 0]);
    expect(rsi(flatBars([5, 5, 5, 5]), 3).map((p) => p.value)).toEqual([50]);
    expect(rsi(flatBars([1, 2, 3]), 3)).toEqual([]);
  });

  it("기본 9 이면 10번째 봉부터 값이 있다", () => {
    const bars = wavyBars(20);
    expect(rsi(bars)[0].time).toBe(bars[RSI.period].time);
  });

  it("30 상향 돌파, 70 상향 돌파, 70 하향 이탈", () => {
    const signals = rsiSignals(pts([25, 35, 65, 75, 68]));
    expect(signals.map((s) => [s.kind, s.time, s.bars_ago])).toEqual([
      ["RSI_OVERSOLD_EXIT", dayOf(1), 3],
      ["RSI_OVERBOUGHT_ENTER", dayOf(3), 1],
      ["RSI_OVERBOUGHT_EXIT", dayOf(4), 0],
    ]);
  });

  it("해설 문구: 과매도 탈출 / 과매수 돌파 / 중립", () => {
    expect(rsiVerdict(32.4, [{ time: dayOf(0), kind: "RSI_OVERSOLD_EXIT", bars_ago: 0 }]).text).toBe(
      "과매도(30) 선 상향 돌파, 단기 저점 매수세 유입",
    );
    expect(rsiVerdict(73.8, [{ time: dayOf(0), kind: "RSI_OVERBOUGHT_ENTER", bars_ago: 0 }]).text).toBe(
      "과매수(70) 기준선 돌파, 단기 과열 및 차익실현 주의",
    );
    expect(rsiVerdict(54, []).text).toBe("기준선(50) 위 강세 영역 유지 중");
  });
});

describe("차트 탭 연결", () => {
  const daily = wavyBars(400);

  it("3개월만 보여줘도 전체 이력으로 계산해 화면 첫 봉부터 선이 있다", () => {
    for (const preset of ["stoch", "rsi"] as const) {
      const r = analyzePreset(daily, preset, "3m");
      expect(r.oscillator?.kind).toBe(preset);
      for (const line of r.oscillator!.lines) {
        expect(line.points[0].time).toBe(r.bars[0].time);
        expect(line.points[line.points.length - 1].time).toBe(r.bars[r.bars.length - 1].time);
      }
      // 같은 날짜의 값은 기간과 상관없이 같다 (앞부분이 잘려 다시 계산되지 않음)
      const r1y = analyzePreset(daily, preset, "1y");
      const v3 = r.oscillator!.lines[0].points[0];
      expect(r1y.oscillator!.lines[0].points.find((p) => p.time === v3.time)?.value).toBe(v3.value);
      expect(r.points[0].label).toBe("현재");
      expect(r.points[1].label).toBe("판단");
    }
  });

  it("다른 기법·초기화에는 하단 패널이 없다", () => {
    for (const preset of ["ma", "sr", "bb", "candle", "none"] as const) {
      expect(analyzePreset(daily, preset, "6m").oscillator).toBeNull();
    }
  });

  it("주봉은 주 단위로 계산하고 해설도 주 기준", () => {
    const r = analyzePreset(daily, "rsi", "weekly");
    expect(r.unit).toBe("week");
    expect(r.bars.length).toBeLessThan(70);
    const sig = r.points.find((p) => p.label === "최근 신호");
    if (sig) expect(sig.value).toMatch(/(이번 주|주 전)\)$/);
  });

  it("AI 쉬운 해설 사실에 두 지표 수치가 들어간다", () => {
    const facts = chartFacts(daily);
    expect(facts.some((f) => f.startsWith("[스토캐스틱 슬로우 8·2·3") && f.includes("Slow %K"))).toBe(true);
    expect(facts.some((f) => f.startsWith("[RSI 9") && f.includes("RSI(9)"))).toBe(true);
  });
});
