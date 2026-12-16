import "server-only";
import { createUnsubscribeToken } from "@/lib/mail/unsubscribe";
import { isSuppressed, normaliseEmail } from "@/lib/mail/suppression";
import {
  recordSend,
  relationshipRoomLeft,
  type SendStatus,
} from "@/lib/mail/log";

/**
 * The one door every outbound message goes through.
 *
 * Nothing else in the codebase talks to Resend. That is the whole point: the
 * suppression check, the daily ceiling, the unsubscribe footer and the audit
 * row are not things a caller can forget, because a caller cannot reach the
 * provider without passing them.
 *
 * Two classes, and the difference matters:
 *
 *   operational   — a proof to the desk, a finished flyer to the agent who
 *                   ordered it. Someone asked for this specific thing. It is
 *                   never suppressed and never held back by the budget, because
 *                   silently dropping it would break the promise that a request
 *                   always gets an answer. Still logged.
 *
 *   relationship  — anything reaching a person who did not just ask for it: an
 *                   anniversary note, a review request. Suppression-checked,
 *                   budget-checked, and it does not leave without a postal
 *                   address and an unsubscribe link on it.
 */

const ENDPOINT = "https://api.resend.com/emails";

const DEFAULT_FROM = "LCR Marketing Desk <desk@lcrmarketingportal.com>";
const DEFAULT_TO = "desk@example.com";

export type MailClass = "operational" | "relationship";

export type MailAttachment = { filename: string; bytes: Buffer };

export type OutboundMessage = {
  /** One recipient per message, so one row in the log means one person. */
  to: string;
  cls: MailClass;
  /** Short stable identifier for the kind of message, e.g. "review_proof". */
  template: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  bcc?: string[];
  attachments?: MailAttachment[];
  /** Request id, closing id — whatever this message is about. */
  reference?: string;
  /**
   * What the audit row should say this was, when the real subject must not be
   * written down.
   *
   * Added because a sign-in code was going out with the code in the subject
   * line — which is good on a phone, where the notification shows it without
   * opening anything — and recordSend was faithfully copying that subject into
   * the sheet. The comment two files away said the log must never hold a live
   * code. It did.
   *
   * The log needs to know a message happened, to whom, and whether it landed.
   * It does not need its contents.
   */
  logSubject?: string;
  /**
   * Why this person is hearing from us, in their words not ours, printed in the
   * footer. CAN-SPAM does not require it; being able to answer "why am I
   * getting this?" honestly does.
   *
   * It defaults to the past-client sentence because that was true of everything
   * this system sent first. An open-house visitor has never worked with us, and
   * telling them they have would be a small lie printed under a compliance
   * notice, which is the worst place to put one.
   */
  consentReason?: string;
};

export type DeliveryOutcome = {
  ok: boolean;
  status: SendStatus;
  reason?: string;
};

export function mailFrom(): string {
  return process.env.NOTIFY_FROM || DEFAULT_FROM;
}

export function deskAddress(): string {
  return process.env.NOTIFY_TO || DEFAULT_TO;
}

/**
 * Where links in mail have to point.
 *
 * Exported because anything building an email body needs the same answer — a
 * relative path is fine in a page and useless in an inbox.
 */
export function siteOrigin(): string {
  const explicit = process.env.PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  return "https://www.lcrmarketingportal.com";
}

/**
 * CAN-SPAM wants a physical postal address on commercial mail, and TREC
 * 535.155(a)(1) wants the broker's name on anything that advertises.
 *
 * Rather than shipping a footer with a placeholder in it, relationship mail
 * refuses to send until this is configured. A compliance requirement the system
 * can silently skip is one that eventually gets skipped.
 */
export function postalAddress(): string {
  return (process.env.BROKERAGE_POSTAL_ADDRESS ?? "").trim();
}

function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function unsubscribeUrl(email: string): string {
  return `${siteOrigin()}/api/unsubscribe?token=${encodeURIComponent(
    createUnsubscribeToken(email),
  )}`;
}

const DEFAULT_CONSENT_REASON =
  "You are receiving this because you have worked with Leslie Cain Realty.";

function textFooter(email: string, reason: string): string {
  return [
    "",
    "—",
    `Leslie Cain Realty · Broker: Leslie Cain · lesliecainrealty.com`,
    postalAddress(),
    "",
    reason,
    `Stop receiving these: ${unsubscribeUrl(email)}`,
  ].join("\n");
}

function htmlFooter(email: string, reason: string): string {
  const url = unsubscribeUrl(email);
  return `<div style="margin-top:28px;padding-top:14px;border-top:1px solid #e2dcda;color:#6b6360;font:400 12px/1.6 Arial,sans-serif">
  <div><strong style="color:#1a1a1a">Leslie Cain Realty</strong> · Broker: Leslie Cain · lesliecainrealty.com</div>
  <div>${esc(postalAddress())}</div>
  <div style="margin-top:8px">${esc(reason)}<br>
  <a href="${esc(url)}" style="color:#8A1717">Stop receiving these emails</a></div>
</div>`;
}

function attachmentsFor(files: MailAttachment[] | undefined) {
  const usable = (files ?? []).filter(
    (file) => file && file.bytes && file.bytes.length > 0,
  );
  if (!usable.length) return {};
  return {
    attachments: usable.map((file) => ({
      filename: file.filename,
      content: file.bytes.toString("base64"),
    })),
  };
}

/**
 * Send one message. Never throws — callers get an outcome and decide.
 *
 * A submission must not fail because a mail server had a bad minute, and a
 * fulfillment run must not strand a row because a proof bounced.
 */
export async function deliver(
  message: OutboundMessage,
): Promise<DeliveryOutcome> {
  const to = normaliseEmail(message.to);
  const base = {
    to,
    cls: message.cls,
    template: message.template,
    subject: message.logSubject ?? message.subject,
    reference: message.reference,
  };

  if (process.env.LCR_DEMO === "1") {
    // Portfolio demo: nothing is ever sent.
    return { ok: false, status: "failed", reason: "demo mode: mail disabled" };
  }

  if (!to || !to.includes("@")) {
    await recordSend({ ...base, status: "failed", reason: "no recipient" });
    return { ok: false, status: "failed", reason: "no recipient" };
  }

  let text = message.text;
  let html = message.html;
  const headers: Record<string, string> = {};

  if (message.cls === "relationship") {
    if (!postalAddress()) {
      const reason =
        "BROKERAGE_POSTAL_ADDRESS is not set, so this would ship without the postal address CAN-SPAM requires";
      await recordSend({ ...base, status: "failed", reason });
      return { ok: false, status: "failed", reason };
    }

    if (await isSuppressed(to)) {
      await recordSend({ ...base, status: "suppressed", reason: "on the suppression list" });
      return { ok: false, status: "suppressed", reason: "on the suppression list" };
    }

    if ((await relationshipRoomLeft()) <= 0) {
      const reason = "no room left in today's relationship budget";
      await recordSend({ ...base, status: "capped", reason });
      return { ok: false, status: "capped", reason };
    }

    const consentLine =
      (message.consentReason ?? "").trim() || DEFAULT_CONSENT_REASON;
    text = `${text}\n${textFooter(to, consentLine)}`;
    if (html) html = `${html}${htmlFooter(to, consentLine)}`;

    // One-click unsubscribe. Gmail and Apple Mail honour these, which keeps the
    // opt-out from depending on someone finding the link in the footer.
    headers["List-Unsubscribe"] = `<${unsubscribeUrl(to)}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    const reason = "RESEND_API_KEY is not set";
    console.info(`${message.template}: ${reason}, so no email was sent.`);
    await recordSend({ ...base, status: "failed", reason });
    return { ok: false, status: "failed", reason };
  }

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: mailFrom(),
        to: [to],
        ...(message.bcc?.length ? { bcc: message.bcc } : {}),
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        subject: message.subject,
        text,
        ...(html ? { html } : {}),
        ...(Object.keys(headers).length ? { headers } : {}),
        ...attachmentsFor(message.attachments),
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const reason = `${response.status}: ${detail.slice(0, 300)}`;
      console.error(`${message.template} failed (${reason})`);
      await recordSend({ ...base, status: "failed", reason });
      return { ok: false, status: "failed", reason };
    }

    const body = (await response.json().catch(() => ({}))) as { id?: string };
    await recordSend({ ...base, status: "sent", providerId: body.id ?? "" });
    return { ok: true, status: "sent" };
  } catch (caught) {
    const reason = caught instanceof Error ? caught.message : String(caught);
    console.error(`${message.template} threw:`, caught);
    await recordSend({ ...base, status: "failed", reason });
    return { ok: false, status: "failed", reason };
  }
}
