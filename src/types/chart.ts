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

/** [Phase 6] 차트 기간: 일봉 3개월 / 6개월(기본) / 1년, 또는 전체 이력 주봉 */
export type ChartRange = "3m" | "6m" | "1y" | "weekly";

export const CHART_RANGES: { value: ChartRange; label: string }[] = [
  { value: "3m", label: "3개월" },
  { value: "6m", label: "6개월" },
  { value: "1y", label: "1년" },
  { value: "weekly", label: "주봉" },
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

/** 해설 배너 한 줄 (tone: up 빨강 / down 파랑 / neutral 기본색) */
export interface SummaryPoint {
  label: string;
  value: string;
  tone: "up" | "down" | "neutral";
}

export type MaAlignment = "BULL" | "BEAR" | "MIXED";

export interface ChartAnalysisResponse {
  stock_code: string;
  stock_name: string;
  preset: ChartPreset;
  /** [Phase 6] 요청한 기간 */
  range: ChartRange;
  /** 봉 단위: 일봉 / 주봉 */
  unit: "day" | "week";
  /** 화면에 그릴 봉 (선택한 기간만큼) */
  bars: OhlcvBar[];
  lines: ChartLine[];
  markers: ChartMarker[];
  levels: PriceLevel[];
  volume_profile: VolumeProfile | null;
  /** 상단 1줄 자동 해설 (코드로 생성) */
  comment: string;
  /** 해설을 항목별로 나눈 것 (배너에 한 줄씩) */
  points: SummaryPoint[];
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

/** [차트 분석] AI 쉬운 해설 (코드가 계산한 사실만 Gemini 가 풀어 씀) */
export interface ChartAiResponse {
  ok: boolean;
  lines: string[];
  /** 실패·키 없음 안내 */
  notice: string | null;
  /** AI 에 넘긴 사실 문장 (근거 보기) */
  facts: string[];
  generated_at: string;
  cached: boolean;
  /** 일시 오류(503 등) → 화면이 잠시 뒤 자동으로 다시 요청 */
  retry?: boolean;
}
