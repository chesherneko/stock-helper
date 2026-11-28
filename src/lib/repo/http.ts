import "server-only";
import { NextResponse } from "next/server";
import type { ApiErrorBody } from "@/types";
import { RepoError } from "./errors";

export function errorResponse(err: unknown): NextResponse<ApiErrorBody> {
  if (err instanceof RepoError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
  console.error("[api] unexpected error", err);
  return NextResponse.json(
    { error: "서버에서 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.", code: "SERVER_ERROR" },
    { status: 500 },
  );
}

export function notImplemented(phase: number, feature: string): NextResponse<ApiErrorBody & { phase: number }> {
  return NextResponse.json(
    { error: `${feature} 기능은 Phase ${phase}에서 구현됩니다.`, code: "NOT_IMPLEMENTED", phase },
    { status: 501 },
  );
}
