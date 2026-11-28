/** [Phase 3] 차트 분석 탭 */
export type ChartPreset = "ma" | "sr" | "bollinger" | "candle";

export const CHART_PRESETS: { value: ChartPreset; label: string }[] = [
  { value: "ma", label: "이동평균선 & 정배열" },
  { value: "sr", label: "수평 지지·저항 & 매물대" },
  { value: "bollinger", label: "볼린저 밴드 (변동성)" },
  { value: "candle", label: "핵심 캔들 패턴" },
];

export interface OhlcvBar {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LinePoint {
  time: string;
  value: number;
}

export interface ChartMarker {
  time: string;
  position: "aboveBar" | "belowBar";
  shape: "arrowUp" | "arrowDown" | "circle";
  text: string;
}

export interface PriceLevel {
  price: number;
  kind: "SUPPORT" | "RESISTANCE";
  touches: number;
}

export interface VolumeProfileBucket {
  price_from: number;
  price_to: number;
  volume: number;
}

export interface ChartAnalysis {
  stock_code: string;
  preset: ChartPreset;
  bars: OhlcvBar[];
  lines: { name: string; points: LinePoint[] }[];
  markers: ChartMarker[];
  levels: PriceLevel[];
  volume_profile: VolumeProfileBucket[];
  one_line_comment: string;
  generated_at: string;
}
