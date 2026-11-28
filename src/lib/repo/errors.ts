import type { ApiErrorBody } from "@/types";

export class RepoError extends Error {
  constructor(
    public readonly code: ApiErrorBody["code"],
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "RepoError";
  }
}
