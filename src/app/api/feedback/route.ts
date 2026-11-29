import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/repo/http";
import { checkRate, submitFeedback } from "@/lib/services/feedback";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** POST /api/feedback  body { message, context? } — [문의] 버튼 */
export async function POST(req: NextRequest) {
  try {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
    checkRate(ip);
    const body = (await req.json().catch(() => ({}))) as { message?: unknown; context?: unknown };
    const pinHash = req.headers.get("x-user-pin-hash");
    const result = await submitFeedback({
      message: typeof body.message === "string" ? body.message : "",
      context: typeof body.context === "string" ? body.context.slice(0, 100) : null,
      pinHash: pinHash && /^[0-9a-f]{64}$/.test(pinHash) ? pinHash : null,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
