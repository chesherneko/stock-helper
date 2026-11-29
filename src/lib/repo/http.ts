import "server-only";
import { NextResponse } from "next/server";
import type { ApiErrorBody } from "@/types";
import { RepoError } from "./errors";

const NO_STORE = { "Cache-Control": "no-store" };

export function errorResponse(err: unknown): NextResponse<ApiErrorBody> {
  if (err instanceof RepoError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status, headers: NO_STORE });
  }
  console.error("[api] unexpected error", err);
  return NextResponse.json(
    { error: "서버에서 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.", code: "SERVER_ERROR" },
    { status: 500, headers: NO_STORE },
  );
}
