import type { FinancialPeriodRow, FsDiv } from "@/types";
import { NotImplementedError } from "./notImplemented";

/** [Phase 2] Open DART 어댑터 — corpCode 매핑, 공시 목록, 재무제표(CFS→OFS 폴백) */
export interface DartDisclosure {
  rcept_no: string;
  report_nm: string;
  rcept_dt: string; // YYYYMMDD
  url: string;
}

export interface OpenDartAdapter {
  fetchCorpCodeMap(): Promise<Map<string, string>>; // stock_code → corp_code
  listDisclosures(corpCode: string, days: number): Promise<DartDisclosure[]>;
  fetchFinancials(
    corpCode: string,
  ): Promise<{ fs_div: FsDiv; annual: FinancialPeriodRow[]; quarterly: FinancialPeriodRow[] }>;
}

export const openDartAdapter: OpenDartAdapter = {
  async fetchCorpCodeMap() {
    throw new NotImplementedError("DART corpCode 매핑", 2);
  },
  async listDisclosures() {
    throw new NotImplementedError("DART 공시 목록", 2);
  },
  async fetchFinancials() {
    throw new NotImplementedError("DART 재무제표", 2);
  },
};
