/** [Phase 3] 차트 분석 탭 */
export type ChartPreset = "ma" | "sr" | "bb" | "candle" | "none";

/** 드롭다운에 보이는 4종 (none 은 [초기화] 버튼 전용) */
export const CHART_PRESETS: { value: Exclude<ChartPreset, "none">; label: string }[] = [
  { value: "ma", label: "이동평균선 & 정배열" },
  { value: "sr", label: "수평 지지·저항 & 매물대" },
  { value: "bb", label: "볼린저 밴드 (변동성)" },
  { value: "candle", label: "핵심 캔들 패턴" },
];

export const CHART_PRESET_VALUES: readonly ChartPreset[] = ["ma", "sr", "bb", "candle", "none"];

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

export interface ChartLine {
  id: string;
  name: string;
  color: string;
  width: 1 | 2 | 3;
  /** 0 실선, 2 점선 (lightweight-charts LineStyle 값) */
  style: 0 | 2;
  points: LinePoint[];
}

export interface ChartMarker {
  time: string;
  position: "aboveBar" | "belowBar";
  shape: "arrowUp" | "arrowDown" | "circle";
  color: string;
  text: string;
}

export interface PriceLevel {
  price: number;
  kind: "SUPPORT" | "RESISTANCE";
  /** 이 가격대에 모인 피벗 고점·저점 수 */
  touches: number;
  /** 화면 표시용 이름 (예: "1차 저항") */
  label: string;
  /** 현재가 대비 % */
  distance_pct: number;
}

export interface VolumeProfileBucket {
  price_from: number;
  price_to: number;
  volume: number;
}

export interface VolumeProfile {
  buckets: VolumeProfileBucket[];
  /** 거래량이 가장 많이 쌓인 구간(최대 매물대) 번호 */
  max_index: number;
}

export type MaAlignment = "BULL" | "BEAR" | "MIXED";

export interface ChartAnalysisResponse {
  stock_code: string;
  stock_name: string;
  preset: ChartPreset;
  /** 화면에 그릴 최근 6개월 일봉 */
  bars: OhlcvBar[];
  lines: ChartLine[];
  markers: ChartMarker[];
  levels: PriceLevel[];
  volume_profile: VolumeProfile | null;
  /** 상단 1줄 자동 해설 (코드로 생성) */
  comment: string;
  last_close: number;
  change_pct: number;
  source: "naver" | "yahoo";
  /** 시세 수집 시각 */
  fetched_at: string;
  cached: boolean;
  /** 외부 시세 장애로 이전에 받아 둔 결과를 보여주는 중 */
  stale: boolean;
  notices: string[];
}
