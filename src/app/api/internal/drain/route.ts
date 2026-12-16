import { NextResponse } from "next/server";
import { checkWorkerAuth } from "@/lib/worker-auth";
import { deliver } from "@/lib/mail/send";
import { renderQueued } from "@/lib/mail/templates";
import { relationshipRoomLeft, clearSendCountCache } from "@/lib/mail/log";
import { dueMessages, settle, MAX_ATTEMPTS } from "@/lib/mail/queue";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST (or GET) /api/internal/drain
 *
 * Sends whatever relationship mail is due, up to whatever room is left in the
 * day's budget. Runs on a schedule; the ceiling is the reason it exists.
 *
 * Deliberately conservative about how much it takes per pass. The daily budget
 * is the real limit, but a single pass also stops well short of it so that a
 * large batch spreads across the day rather than arriving in one block at 7am —
 * which is what a person on the receiving end would actually notice.
 *
 * Vercel cron does not retry and delivery is best effort, so this is written to
 * be safely re-runnable: a row is only ever moved out of "queued" after its
 * send has been settled one way or the other.
 */

const PER_PASS_LIMIT = 12;

function authorized(request: Request): boolean {
  if (checkWorkerAuth(request)) return true;

  const cronSecret = process.env.CRON_SECRET ?? "";
  if (!cronSecret) return false;

  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${cronSecret}`;
}

async function run(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();

  try {
    clearSendCountCache();
    const room = await relationshipRoomLeft();
    const take = Math.min(room, PER_PASS_LIMIT);

    if (take <= 0) {
      return NextResponse.json({
        ok: true,
        ms: Date.now() - started,
        room,
        sent: [],
        note: "No room left in today's relationship budget. Nothing was sent.",
      });
    }

    const due = await dueMessages(take);
    const sent: Record<string, unknown>[] = [];
    const failed: Record<string, unknown>[] = [];

    for (const item of due) {
      const body = renderQueued(item.template, item.payload);

      if (!body) {
        // An unknown template will never render, so retrying it is pointless.
        await settle(
          item.rowNumber,
          "failed",
          item.attempts + 1,
          `Unknown template "${item.template}"`,
        );
        failed.push({
          queue_id: item.queue_id,
          reason: `unknown template "${item.template}"`,
        });
        continue;
      }

      const outcome = await deliver({
        to: item.to,
        cls: "relationship",
        template: item.template,
        subject: item.subject,
        text: body.text,
        html: body.html,
        // The queue row's own reference where there is one, so a line in the
        // send log can be traced back to the client it was about rather than
        // only to the queue row it came from.
        reference: item.reference || item.queue_id,
        // Set by the templates written in one agent's voice. Without this a
        // message that says "reply to this" replies to the marketing desk.
        replyTo: body.replyTo,
        // An open-house visitor has never worked with us, so the footer must
        // not tell them they have.
        consentReason: body.consentReason,
      });

      const attempts = item.attempts + 1;

      if (outcome.ok) {
        await settle(item.rowNumber, "sent", attempts);
        sent.push({ queue_id: item.queue_id, to: item.to, template: item.template });
        continue;
      }

      // Suppressed is a final answer, not a failure to retry. So is running out
      // of attempts. Anything else gets another pass.
      if (outcome.status === "suppressed") {
        await settle(item.rowNumber, "cancelled", attempts, outcome.reason ?? "suppressed");
        failed.push({ queue_id: item.queue_id, reason: "suppressed" });
        continue;
      }

      if (outcome.status === "capped") {
        // The budget ran out mid-pass. Leave it queued and stop.
        break;
      }

      const terminal = attempts >= MAX_ATTEMPTS;
      await settle(
        item.rowNumber,
        terminal ? "failed" : "queued",
        attempts,
        outcome.reason ?? "send failed",
      );
      failed.push({
        queue_id: item.queue_id,
        reason: outcome.reason ?? "send failed",
        attempts,
        giving_up: terminal,
      });
    }

    return NextResponse.json({
      ok: true,
      ms: Date.now() - started,
      room_at_start: room,
      considered: due.length,
      sent,
      failed,
    });
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Drain run failed:", caught);
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : "Drain failed" },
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
