import "server-only";
import { deliver, deskAddress, type MailAttachment } from "@/lib/mail/send";

/**
 * The three operational messages.
 *
 *   1. notifyNewRequest  — an agent ordered something (existing behaviour)
 *   2. sendReviewEmail   — the rendered flyer, to the marketing desk, with
 *                          signed approve/reject links
 *   3. sendAgentDelivery — the approved flyer, to the agent who asked for it
 *
 * All three are operational rather than relationship mail: in every case
 * somebody asked for this exact thing and is waiting on the answer. So they are
 * never suppressed and never held back by the daily budget — but they do go
 * through the same door as everything else, which means they are logged and
 * they count against the day's total. The relationship reserve in mail/log.ts
 * is what keeps that affordable.
 *
 * Nothing here throws. A submission must never fail because a mail server had
 * a bad minute, and a fulfillment run must not strand a row because the review
 * email bounced — callers get a boolean and decide.
 */

type OperationalArgs = {
  to: string;
  template: string;
  bcc?: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: MailAttachment[];
  reference?: string;
};

async function sendOperational(args: OperationalArgs): Promise<boolean> {
  const outcome = await deliver({ ...args, cls: "operational" });
  return outcome.ok;
}

/* ------------------------------------------------------------------ */
/* 1. Submission notice — unchanged behaviour, new sender             */
/* ------------------------------------------------------------------ */

export type RequestNotice = {
  requestId: string;
  agentName: string;
  agentEmail: string;
  serviceName: string;
  listing: string;
  statusUrl: string;
};

function noticeBody(notice: RequestNotice): string {
  return [
    `${notice.agentName} just ordered a ${notice.serviceName}.`,
    "",
    notice.listing ? `Listing:    ${notice.listing}` : "",
    `Sending to: ${notice.agentEmail}`,
    `Reference:  ${notice.requestId}`,
    "",
    `Status page: ${notice.statusUrl}`,
    "",
    "The fulfillment run picks this up on its next pass and emails you a",
    "proof to approve before anything reaches the agent.",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export async function notifyNewRequest(notice: RequestNotice): Promise<void> {
  await sendOperational({
    to: deskAddress(),
    template: "request_notice",
    replyTo: notice.agentEmail,
    subject: `Marketing request: ${notice.serviceName} for ${notice.agentName}`,
    text: noticeBody(notice),
    reference: notice.requestId,
  });
}

/* ------------------------------------------------------------------ */
/* 2. Review email — the approval gate                                */
/* ------------------------------------------------------------------ */

function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** One attachment. Bytes, not base64 - the encoding lives in one place. */
export type EmailFile = { filename: string; bytes: Buffer };

export type ReviewEmail = {
  requestId: string;
  serviceName: string;
  designName: string;
  agentName: string;
  agentEmail: string;
  listing: string;
  /** Agent-typed event time, flagged as such in the email. */
  eventDatetime: string;
  /** Public Lofty URL so Bob can eyeball price and photos. */
  listingUrl: string;
  /** Public Blob URL, empty when Blob is unavailable. */
  flyerUrl: string;
  approveUrl: string;
  rejectUrl: string;
  statusUrl: string;
  png: Buffer;
  filename: string;
  /** Attachments beyond the primary one. The social pack sends three. */
  extraFiles?: EmailFile[];
};

export async function sendReviewEmail(review: ReviewEmail): Promise<boolean> {
  const facts: [string, string][] = [
    ["Agent", `${review.agentName} (${review.agentEmail})`],
    ["Piece", review.serviceName],
    ["Design", review.designName],
    ["Listing", review.listing],
  ];
  if (review.eventDatetime) {
    facts.push(["Event time", `${review.eventDatetime} — typed by the agent`]);
  }

  const text = [
    `${review.agentName} ordered a ${review.serviceName} (${review.designName}).`,
    "",
    ...facts.map(([k, v]) => `${k}: ${v}`),
    review.listingUrl ? `Listing page: ${review.listingUrl}` : "",
    review.flyerUrl ? `Flyer: ${review.flyerUrl}` : "",
    "",
    `APPROVE and send to the agent: ${review.approveUrl}`,
    `REJECT: ${review.rejectUrl}`,
    "",
    `Reference ${review.requestId} · ${review.statusUrl}`,
    "Nothing reaches the agent until you click approve.",
  ]
    .filter((line) => line !== "")
    .join("\n");

  const rows = facts
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 14px 4px 0;color:#6b6360;font:600 12px/1.4 Arial,sans-serif;text-transform:uppercase;letter-spacing:1px;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;font:400 14px/1.5 Arial,sans-serif;color:#1a1a1a">${esc(v)}</td></tr>`,
    )
    .join("");

  const html = `<div style="max-width:640px;margin:0 auto;font-family:Arial,sans-serif;color:#1a1a1a">
  <p style="font:700 18px/1.3 Arial,sans-serif;margin:0 0 4px">${esc(review.agentName)} ordered a ${esc(review.serviceName)}</p>
  <p style="margin:0 0 18px;color:#6b6360;font-size:14px">Nothing reaches the agent until you approve it.</p>
  <table style="border-collapse:collapse;margin-bottom:18px">${rows}</table>
  ${
    review.listingUrl
      ? `<p style="margin:0 0 18px;font-size:14px"><a href="${esc(review.listingUrl)}" style="color:#8A1717">Open the listing page</a> to check price and photos.</p>`
      : ""
  }
  <p style="margin:0 0 22px">
    <a href="${esc(review.approveUrl)}" style="display:inline-block;background:#8A1717;color:#fff;text-decoration:none;padding:14px 26px;font:700 13px/1 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase">Approve &amp; send to agent</a>
    <a href="${esc(review.rejectUrl)}" style="display:inline-block;margin-left:10px;border:1px solid #cfcfcf;color:#1a1a1a;text-decoration:none;padding:13px 24px;font:700 13px/1 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase">Reject</a>
  </p>
  ${
    review.flyerUrl
      ? `<p style="margin:0 0 10px"><a href="${esc(review.flyerUrl)}"><img src="${esc(review.flyerUrl)}" alt="Flyer proof" style="width:100%;max-width:620px;border:1px solid #e2dcda"></a></p>`
      : `<p style="margin:0 0 10px;font-size:14px;color:#6b6360">The flyer is attached to this email.</p>`
  }
  <p style="color:#6b6360;font-size:12px;margin-top:20px">Reference ${esc(review.requestId)} · <a href="${esc(review.statusUrl)}" style="color:#8A1717">status page</a></p>
</div>`;

  return sendOperational({
    to: deskAddress(),
    template: "review_proof",
    subject: `Review: ${review.serviceName} for ${review.agentName} (${review.requestId})`,
    text,
    html,
    attachments: [
      { filename: review.filename, bytes: review.png },
      ...(review.extraFiles ?? []),
    ],
    reference: review.requestId,
  });
}

/* ------------------------------------------------------------------ */
/* 3. Agent delivery — only ever sent from an approve click            */
/* ------------------------------------------------------------------ */

export type AgentDelivery = {
  requestId: string;
  serviceName: string;
  agentName: string;
  agentEmail: string;
  listing: string;
  flyerUrl: string;
  statusUrl: string;
  png: Buffer;
  filename: string;
  /** Attachments beyond the primary one. The social pack sends three. */
  extraFiles?: EmailFile[];
};

export async function sendAgentDelivery(
  delivery: AgentDelivery,
): Promise<boolean> {
  const firstName = delivery.agentName.trim().split(/\s+/)[0] || "there";

  const text = [
    `${firstName} — your ${delivery.serviceName} is ready.`,
    "",
    delivery.listing ? `Listing: ${delivery.listing}` : "",
    "",
    "It's attached to this email, print-ready at full resolution.",
    delivery.flyerUrl ? `Download again any time: ${delivery.flyerUrl}` : "",
    "",
    `Reference ${delivery.requestId} · ${delivery.statusUrl}`,
    "",
    "Leslie Cain Realty · Your KEY to SOLD in East Texas",
  ]
    .filter((line) => line !== "")
    .join("\n");

  const html = `<div style="max-width:620px;margin:0 auto;font-family:Arial,sans-serif;color:#1a1a1a">
  <p style="font:700 18px/1.3 Arial,sans-serif;margin:0 0 6px">${esc(firstName)} — your ${esc(delivery.serviceName)} is ready.</p>
  ${delivery.listing ? `<p style="margin:0 0 16px;color:#6b6360;font-size:14px">${esc(delivery.listing)}</p>` : ""}
  <p style="margin:0 0 18px;font-size:14px">It's attached to this email, print-ready at full resolution.</p>
  ${
    delivery.flyerUrl
      ? `<p style="margin:0 0 20px"><a href="${esc(delivery.flyerUrl)}" style="display:inline-block;background:#8A1717;color:#fff;text-decoration:none;padding:14px 26px;font:700 13px/1 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase">Download your flyer</a></p>
  <p style="margin:0 0 10px"><img src="${esc(delivery.flyerUrl)}" alt="${esc(delivery.serviceName)}" style="width:100%;max-width:600px;border:1px solid #e2dcda"></p>`
      : ""
  }
  <p style="color:#6b6360;font-size:12px;margin-top:22px">Reference ${esc(delivery.requestId)} · <a href="${esc(delivery.statusUrl)}" style="color:#8A1717">status page</a><br>Leslie Cain Realty · Your KEY to SOLD in East Texas</p>
</div>`;

  return sendOperational({
    to: delivery.agentEmail,
    template: "agent_delivery",
    bcc: [deskAddress()],
    subject: `Your ${delivery.serviceName} is ready`,
    text,
    html,
    attachments: [
      { filename: delivery.filename, bytes: delivery.png },
      ...(delivery.extraFiles ?? []),
    ],
    reference: delivery.requestId,
  });
}
