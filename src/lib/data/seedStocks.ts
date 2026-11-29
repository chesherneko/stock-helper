import type { StockMaster } from "@/types";

/**
 * 데모 모드(Supabase 미설정) 기본 종목 30개 (supabase/seed.sql 과 동일한 목록).
 * Supabase 미설정(데모 모드)일 때 인메모리 stock_master 로 사용됩니다.
 * corp_code 는 Phase 2 의 Open DART corpCode.xml 매핑에서 채웁니다.
 */
type Seed = Omit<StockMaster, "corp_code" | "updated_at">;

export const SEED_STOCKS: Seed[] = [
  // 반도체
  { stock_code: "005930", stock_name: "삼성전자", market: "KOSPI", custom_sector: "반도체" },
  { stock_code: "000660", stock_name: "SK하이닉스", market: "KOSPI", custom_sector: "반도체" },
  { stock_code: "042700", stock_name: "한미반도체", market: "KOSPI", custom_sector: "반도체" },
  { stock_code: "058470", stock_name: "리노공업", market: "KOSDAQ", custom_sector: "반도체" },
  // 2차전지
  { stock_code: "373220", stock_name: "LG에너지솔루션", market: "KOSPI", custom_sector: "2차전지" },
  { stock_code: "006400", stock_name: "삼성SDI", market: "KOSPI", custom_sector: "2차전지" },
  { stock_code: "003670", stock_name: "포스코퓨처엠", market: "KOSPI", custom_sector: "2차전지" },
  { stock_code: "247540", stock_name: "에코프로비엠", market: "KOSDAQ", custom_sector: "2차전지" },
  { stock_code: "086520", stock_name: "에코프로", market: "KOSDAQ", custom_sector: "2차전지" },
  // 바이오
  { stock_code: "207940", stock_name: "삼성바이오로직스", market: "KOSPI", custom_sector: "바이오" },
  { stock_code: "068270", stock_name: "셀트리온", market: "KOSPI", custom_sector: "바이오" },
  { stock_code: "196170", stock_name: "알테오젠", market: "KOSDAQ", custom_sector: "바이오" },
  { stock_code: "028300", stock_name: "HLB", market: "KOSDAQ", custom_sector: "바이오" },
  // 방산·조선
  { stock_code: "012450", stock_name: "한화에어로스페이스", market: "KOSPI", custom_sector: "방산·조선" },
  { stock_code: "064350", stock_name: "현대로템", market: "KOSPI", custom_sector: "방산·조선" },
  { stock_code: "329180", stock_name: "HD현대중공업", market: "KOSPI", custom_sector: "방산·조선" },
  { stock_code: "042660", stock_name: "한화오션", market: "KOSPI", custom_sector: "방산·조선" },
  // 전력·로봇
  { stock_code: "267260", stock_name: "HD현대일렉트릭", market: "KOSPI", custom_sector: "전력·로봇" },
  { stock_code: "010120", stock_name: "LS ELECTRIC", market: "KOSPI", custom_sector: "전력·로봇" },
  { stock_code: "277810", stock_name: "레인보우로보틱스", market: "KOSDAQ", custom_sector: "전력·로봇" },
  // 자동차
  { stock_code: "005380", stock_name: "현대차", market: "KOSPI", custom_sector: "자동차" },
  { stock_code: "000270", stock_name: "기아", market: "KOSPI", custom_sector: "자동차" },
  { stock_code: "012330", stock_name: "현대모비스", market: "KOSPI", custom_sector: "자동차" },
  // 금융·지주
  { stock_code: "105560", stock_name: "KB금융", market: "KOSPI", custom_sector: "금융·지주" },
  { stock_code: "055550", stock_name: "신한지주", market: "KOSPI", custom_sector: "금융·지주" },
  { stock_code: "086790", stock_name: "하나금융지주", market: "KOSPI", custom_sector: "금융·지주" },
  // 엔터·플랫폼
  { stock_code: "035420", stock_name: "NAVER", market: "KOSPI", custom_sector: "엔터·플랫폼" },
  { stock_code: "035720", stock_name: "카카오", market: "KOSPI", custom_sector: "엔터·플랫폼" },
  { stock_code: "352820", stock_name: "하이브", market: "KOSPI", custom_sector: "엔터·플랫폼" },
  { stock_code: "041510", stock_name: "에스엠", market: "KOSDAQ", custom_sector: "엔터·플랫폼" },
];
