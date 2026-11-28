import type { RiskLevel } from "@/types";

/**
 * 단기 매매에 민감한 공시 키워드 → 위험도 + 쉬운 풀이 (코드로 판정).
 * Gemini 가 다른 위험도를 내더라도 여기에 걸린 공시는 이 표의 위험도를 우선합니다.
 * 위에서부터 먼저 걸리는 규칙 하나만 적용합니다.
 */
export interface DisclosureRule {
  keyword: string;
  test: RegExp;
  risk: RiskLevel;
  explanation: string;
}

export const DISCLOSURE_RULES: DisclosureRule[] = [
  {
    keyword: "거래정지 해제",
    test: /거래정지해제|매매거래재개/,
    risk: "NEUTRAL",
    explanation: "멈췄던 주식 거래가 다시 풀렸어요. 거래가 재개되면 주가가 크게 움직일 수 있어요.",
  },
  {
    keyword: "거래정지",
    test: /거래정지/,
    risk: "DANGER",
    explanation: "주식 거래가 멈췄어요. 그동안은 사고팔 수 없으니 이유를 꼭 확인하세요.",
  },
  {
    keyword: "유상증자",
    test: /유상증자/,
    risk: "DANGER",
    explanation: "회사가 새 주식을 팔아 돈을 모아요. 주식 수가 늘어 기존 주주 몫이 줄 수 있어요.",
  },
  {
    keyword: "신주인수권부사채",
    test: /신주인수권부사채|(^|[^A-Z])BW([^A-Z]|$)/,
    risk: "DANGER",
    explanation: "새 주식을 살 권리가 붙은 빚(채권)을 냈어요. 권리를 쓰면 주식 수가 늘 수 있어요.",
  },
  {
    keyword: "전환사채(CB)",
    test: /전환사채|(^|[^A-Z])CB([^A-Z]|$)/,
    risk: "DANGER",
    explanation: "나중에 주식으로 바꿀 수 있는 빚(채권)을 냈어요. 주식으로 바뀌면 주식 수가 늘어 주가에 부담이 될 수 있어요.",
  },
  {
    keyword: "공급계약 해지",
    test: /(단일판매|공급계약).*(해지|취소)/,
    risk: "DANGER",
    explanation: "맺었던 큰 판매·공급 계약이 깨졌어요. 기대했던 매출이 줄 수 있어요.",
  },
  {
    keyword: "단일판매·공급계약",
    test: /단일판매|공급계약/,
    risk: "POSITIVE",
    explanation: "회사가 큰 판매·공급 계약을 따냈어요. 앞으로 매출에 보탬이 될 수 있어요.",
  },
  {
    keyword: "조회공시",
    test: /조회공시/,
    risk: "NEUTRAL",
    explanation: "주가가 갑자기 크게 움직여 거래소가 회사에 이유를 물어본 거예요. 회사 답변을 꼭 확인하세요.",
  },
  {
    keyword: "최대주주 변경",
    test: /최대주주(등)?(의)?변경/,
    risk: "DANGER",
    explanation: "회사의 가장 큰 주인이 바뀌어요. 경영 방향이 달라질 수 있어 주가가 크게 출렁일 수 있어요.",
  },
];

/** 공백 제거 + 가운뎃점 통일 ("단일판매ㆍ공급계약 체결" → "단일판매·공급계약체결") */
export function normalizeTitle(title: string): string {
  return title.replace(/[ㆍ•∙]/g, "·").replace(/\s+/g, "");
}

export function matchDisclosureRule(title: string): DisclosureRule | null {
  const t = normalizeTitle(title);
  return DISCLOSURE_RULES.find((r) => r.test.test(t)) ?? null;
}
