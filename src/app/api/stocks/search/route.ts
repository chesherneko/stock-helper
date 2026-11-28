import { NextResponse, type NextRequest } from "next/server";
import type { SearchResponse } from "@/types";
import { searchStocks } from "@/lib/repo/stocks";
import { errorResponse } from "@/lib/repo/http";

export const dynamic = "force-dynamic";

/** GET /api/stocks/search?q=키워드 — 종목명·종목코드 부분 일치 */
export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const result: SearchResponse = await searchStocks(q);
    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
