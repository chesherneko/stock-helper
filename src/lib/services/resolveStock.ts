import "server-only";
import type { StockMaster } from "@/types";
import { RepoError } from "@/lib/repo/errors";
import { getStock, saveCorpCode } from "@/lib/repo/stocks";
import { assertStockCode } from "@/lib/repo/watchlist";
import { dartApiKey } from "@/lib/adapters/env";
import { lookupCorpCode } from "@/lib/adapters/opendart";
import { noticeOf } from "@/lib/adapters/upstream";

export interface ResolvedStock {
  stock: StockMaster;
  corpCode: string | null;
  notices: string[];
  /** corp_code 즉석 조회가 일시 오류로 실패 (캐시를 짧게 두기 위함) */
  corpLookupFailed: boolean;
}

/**
 * 종목 확인 + DART 고유번호(corp_code) 확보.
 * stock_master 에 corp_code 가 비어 있으면 corpCode.xml 로 즉석 조회해 채워 둡니다
 * (seed:dart 를 아직 실행하지 않았거나 데모 모드일 때).
 */
export async function resolveStock(rawCode: unknown): Promise<ResolvedStock> {
  const code = assertStockCode(rawCode);
  const stock = await getStock(code);
  if (!stock) throw new RepoError("STOCK_NOT_FOUND", "등록되지 않은 종목코드입니다.", 404);

  const notices: string[] = [];
  let corpLookupFailed = false;
  let corpCode = stock.corp_code && /^\d{8}$/.test(stock.corp_code) ? stock.corp_code : null;
  if (!corpCode && dartApiKey()) {
    try {
      corpCode = await lookupCorpCode(code);
      if (corpCode) await saveCorpCode(code, corpCode);
      else notices.push("Open DART에서 이 종목의 고유번호를 찾지 못해 공시·재무 정보를 건너뛰었어요.");
    } catch (err) {
      notices.push(noticeOf(err, "dart"));
      corpLookupFailed = true;
    }
  }
  return { stock, corpCode, notices, corpLookupFailed };
}
