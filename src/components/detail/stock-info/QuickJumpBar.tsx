"use client";

import { ChipBar } from "../DetailCommon";
import { SECTIONS, type SectionId } from "./common";

/** [종목 정보] 탭 맨 위 6개 칩: 누른 항목의 카드 하나만 보여 줌 (토글식) */
export function QuickJumpBar({ value, onChange }: { value: SectionId; onChange: (id: SectionId) => void }) {
  return <ChipBar label="종목 정보 항목 고르기" items={SECTIONS} value={value} onChange={onChange} />;
}
