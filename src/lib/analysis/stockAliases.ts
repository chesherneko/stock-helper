/**
 * 뉴스에서 흔히 쓰는 종목 약칭.
 * (seed:dart 후 종목명이 DART 등록명 "현대자동차"로 바뀌어도 기사 속 "현대차"를 찾기 위함)
 */
const ALIASES: Record<string, string[]> = {
  "005380": ["현대차", "현대자동차"],
  "000270": ["기아"],
  "373220": ["LG에너지솔루션", "LG엔솔"],
  "207940": ["삼성바이오로직스", "삼성바이오"],
  "000660": ["SK하이닉스", "하이닉스"],
  "005930": ["삼성전자"],
  "035420": ["NAVER", "네이버"],
  "035720": ["카카오"],
  "329180": ["HD현대중공업"],
  "012450": ["한화에어로스페이스", "한화에어로"],
  "267260": ["HD현대일렉트릭"],
  "010120": ["LS ELECTRIC", "LS일렉트릭"],
  "003670": ["포스코퓨처엠"],
  "086790": ["하나금융지주", "하나금융"],
  "055550": ["신한지주", "신한금융"],
  "105560": ["KB금융", "KB금융지주"],
  "012330": ["현대모비스"],
};

/** 종목명 + 약칭 (중복 제거, 긴 이름 먼저) */
export function stockNames(stockCode: string, stockName: string): string[] {
  const all = [stockName, ...(ALIASES[stockCode] ?? [])].map((s) => s.trim()).filter(Boolean);
  return [...new Set(all)].sort((a, b) => b.length - a.length);
}

/** [공시·테마 레이더] 약칭이 있는 종목 전체 (코드, 이름들) */
export function aliasEntries(): [string, string[]][] {
  return Object.entries(ALIASES);
}
