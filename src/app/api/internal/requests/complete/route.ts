import { NextResponse } from "next/server";
import { checkWorkerAuth } from "@/lib/worker-auth";
import { completeRequest } from "@/lib/worker";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
    request_id?: unknown;
    status?: unknown;
    output_url?: unknown;
    notes?: unknown;
};

function asString(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

/**
 * POST /api/internal/requests/complete
 *
 * Called by the scheduled fulfillment worker once it has finished (or given
 * up on) a request claimed via GET /api/internal/requests. Writes back only
 * status/output_url/notes -- see src/lib/worker.ts.
 */
export async function POST(request: Request) {
    if (!checkWorkerAuth(request)) {
          return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

  let body: Body;
    try {
          body = (await request.json()) as Body;
    } catch {
          return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

  const requestId = asString(body.request_id);
    const status = asString(body.status);

  if (!requestId) {
        return NextResponse.json(
          { error: "request_id is required." },
          { status: 400 },
              );
  }
    if (status !== "complete" && status !== "failed") {
          return NextResponse.json(
            { error: 'status must be "complete" or "failed".' },
            { status: 400 },
                );
    }

  try {
        const found = await completeRequest(requestId, {
                status: status as "complete" | "failed",
                output_url:
                          body.output_url !== undefined ? asString(body.output_url) : undefined,
                notes: body.notes !== undefined ? asString(body.notes) : undefined,
        });

      if (!found) {
              return NextResponse.json(
                { error: "request_id not found." },
                { status: 404 },
                      );
      }
        return NextResponse.json({ ok: true });
  } catch (caught) {
        if (caught instanceof SheetNotConfiguredError) {
                return NextResponse.json({ error: caught.message }, { status: 503 });
        }
        console.error("Worker complete-request write failed:", caught);
        return NextResponse.json(
          { error: "Failed to write back to sheet." },
          { status: 500 },
              );
  }
}
