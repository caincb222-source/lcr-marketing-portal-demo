import { NextResponse } from "next/server";
import { checkWorkerAuth } from "@/lib/worker-auth";
import { scanFollowUps } from "@/lib/followups/data";
import { enqueue, type QueueItem } from "@/lib/mail/queue";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST (or GET) /api/internal/followups
 *
 * Decides who is due for a review request or an anniversary note and puts them
 * in the send queue. It never sends anything itself — the drain does that, on
 * its own schedule, against the daily ceiling.
 *
 * **It does nothing at all unless FOLLOWUPS_ENABLED is "true".**
 *
 * That default is not caution for its own sake. This is the first thing in the
 * system that writes to people who are not LCR agents, and the first run after
 * it is switched on is the one that could do real damage. Left off, it still
 * does the whole scan and reports exactly what it would have queued, so the
 * first look at real names and real addresses happens in a JSON response rather
 * than in somebody's inbox.
 *
 * Turning it on is one environment variable, and everything it would do is
 * visible before you do.
 */

function authorized(request: Request): boolean {
  if (checkWorkerAuth(request)) return true;

  const cronSecret = process.env.CRON_SECRET ?? "";
  if (!cronSecret) return false;

  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${cronSecret}`;
}

function enabled(): boolean {
  return (process.env.FOLLOWUPS_ENABLED ?? "").trim().toLowerCase() === "true";
}

async function run(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const live = enabled();

  try {
    const scan = await scanFollowUps();

    const planned = scan.due.map((item) => ({
      kind: item.kind,
      reference: item.reference,
      to: item.client.email,
      client: item.client.client_name,
      address: [item.client.address, item.client.city].filter(Boolean).join(", "),
      office: item.office.name,
      subject: item.subject,
    }));

    if (!live) {
      return NextResponse.json({
        ok: true,
        mode: "dry_run",
        note: "FOLLOWUPS_ENABLED is not \"true\", so nothing was queued. This is what would have been.",
        ms: Date.now() - started,
        clients_considered: scan.clientsConsidered,
        would_queue: planned,
        skipped: scan.skipped,
      });
    }

    const items: QueueItem[] = scan.due.map((item) => ({
      to: item.client.email,
      cls: "relationship",
      template: item.kind === "review" ? "review_request" : "anniversary",
      subject: item.subject,
      reference: item.reference,
      payload:
        item.kind === "review"
          ? {
              clientName: item.client.client_name,
              address: item.client.address,
              city: item.client.city,
              agentName: item.client.recorded_by,
              replyTo: item.replyTo,
              reviewUrl: item.office.reviewUrl,
            }
          : {
              clientName: item.client.client_name,
              address: item.client.address,
              city: item.client.city,
              agentName: item.client.recorded_by,
              replyTo: item.replyTo,
              years: item.years,
            },
    }));

    const queued = await enqueue(items);

    return NextResponse.json({
      ok: true,
      mode: "live",
      ms: Date.now() - started,
      clients_considered: scan.clientsConsidered,
      queued: queued.length,
      detail: planned,
      skipped: scan.skipped,
    });
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Follow-up scan failed:", caught);
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : "Follow-up scan failed" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
