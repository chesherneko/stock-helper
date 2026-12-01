/** 계산용 반올림 도우미 (서버·브라우저 공용) */

/** 소수 첫째 자리까지: 12.345 → 12.3 */
export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** 소수 둘째 자리까지: 12.345 → 12.35 */
export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
