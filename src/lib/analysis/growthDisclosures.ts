import type { GrowthDisclosureKind } from "@/types";
import { isRadarCandidate } from "./dartRadarRules";

/**
 * [3년 고성장주 → 최근 공시] 제목만 보고 종류를 나눕니다 (외부 호출 없음).
 * 눈여겨볼 공시 = 공시 레이더 후보 규칙(큰 계약·자사주·제3자 유증·기술이전 등)과 같음.
 */
const EARNINGS_RE = /(사업|반기|분기)보고서|잠정\)?실적|영업\(잠정\)|매출액또는손익구조|손익구조|결산실적|실적공시|감사보고서/;
const STAKE_RE = /소유상황보고서|대량보유|최대주주|특정증권등|주식등의/;

export function classifyGrowthDisclosure(reportNm: string, stockCode: string): GrowthDisclosureKind {
  const t = reportNm.replace(/\s+/g, "");
  if (isRadarCandidate({ corp_cls: "Y", stock_code: stockCode, report_nm: reportNm })) return "NOTABLE";
  if (EARNINGS_RE.test(t)) return "EARNINGS";
  if (STAKE_RE.test(t)) return "STAKE";
  return "OTHER";
}
