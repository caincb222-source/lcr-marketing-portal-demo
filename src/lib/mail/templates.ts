import "server-only";

/**
 * Bodies for queued mail.
 *
 * A queued row stores a template name and a JSON payload, not a rendered body,
 * so wording can be corrected between the moment something is queued and the
 * moment it goes out. That matters most for the batches: an anniversary run
 * queued on Sunday night should be fixable on Monday morning.
 *
 * None of these carry a footer. The brokerage line, the postal address and the
 * unsubscribe link are appended by mail/send.ts to every relationship message,
 * so a template cannot forget them and cannot get them wrong.
 */

export type RenderedBody = {
  text: string;
  html?: string;
  /**
   * Where a reply should land. Set by the templates that are written in one
   * agent's voice, so an answer reaches the person who shook their hand rather
   * than the marketing desk.
   */
  replyTo?: string;
  /**
   * Why this person is getting this, printed in the footer. Left unset means
   * the past-client sentence, which is right for a review request and wrong for
   * somebody who has never worked with us.
   */
  consentReason?: string;
};

function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function str(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

function list(payload: Record<string, unknown>, key: string): string[] {
  const value = payload[key];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/**
 * 535.155(d)(3),(4),(7) reserve "Broker" for Leslie. Everyone else signs with
 * the brokerage name, exactly as they do on the listing pages and the flyers.
 */
function signature(agentName: string, phone: string): string {
  const role = agentName.trim() === "Leslie Cain" ? "Broker" : "Leslie Cain Realty";
  return [agentName, role, phone].filter(Boolean).join(" · ");
}

function num(payload: Record<string, unknown>, key: string): number {
  const value = payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

const WRAP =
  'max-width:560px;margin:0 auto;font:400 15px/1.6 Arial,sans-serif;color:#1a1a1a';
const BUTTON =
  'display:inline-block;background:#8A1717;color:#fff;text-decoration:none;padding:14px 26px;font:700 13px/1 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase';

function paragraphs(lines: string[]): string {
  return lines
    .filter(Boolean)
    .map((line) => `<p style="margin:0 0 14px">${esc(line)}</p>`)
    .join("\n  ");
}

/**
 * Whatever the caller wrote, sent as-is.
 *
 * Exists so the plumbing could be proved end to end before any of the real
 * templates did.
 */
function plain(payload: Record<string, unknown>): RenderedBody | null {
  const text = str(payload, "text");
  if (!text) return null;
  const html = str(payload, "html");
  return html
    ? { text, html }
    : {
        text,
        html: `<div style="${WRAP}">${esc(text).split("\n").join("<br>")}</div>`,
      };
}

/**
 * The review request.
 *
 * The last line is the point of the whole thing: somebody who had a bad
 * experience is given a person to reply to rather than a form to rate us on.
 * Asking only the happy ones is how you end up with a review profile that
 * nobody believes, and steering the unhappy ones away from Google would be
 * gaming it. Offering a human first is neither.
 */
function reviewRequest(payload: Record<string, unknown>): RenderedBody | null {
  const name = str(payload, "clientName");
  const address = str(payload, "address");
  const city = str(payload, "city");
  const agent = str(payload, "agentName");
  const url = str(payload, "reviewUrl");
  const replyTo = str(payload, "replyTo");
  if (!name || !url) return null;

  const lines = [
    `${name} —`,
    `You closed on ${address} a couple of weeks ago, and ${agent} wanted to say thank you properly.`,
    `If we did right by you, would you leave a short review? It is the most useful thing a past client can do for us — it is how the next seller in ${city} decides whether to call.`,
  ];
  const tail = [
    "Two minutes, and it counts for more than you would think.",
    `And if something did not go the way it should have, reply to this instead. ${agent} would rather hear it from you than read it later.`,
  ];

  return {
    text: [...lines, "", url, "", ...tail].join("\n\n"),
    html: `<div style="${WRAP}">
  ${paragraphs(lines)}
  <p style="margin:22px 0"><a href="${esc(url)}" style="${BUTTON}">Leave a review</a></p>
  ${paragraphs(tail)}
</div>`,
    /* The last line invites a reply. It has to reach the agent, or the
       invitation is a lie. */
    replyTo,
  };
}

/**
 * The anniversary note.
 *
 * Deliberately says nothing about what the house is worth now. We hold Leslie
 * Cain Realty's own closings, not the market, and a number in a friendly email
 * would be read as a valuation. The offer to find out is the honest version of
 * the same thing.
 *
 * It also does not use the note the agent recorded. That note exists to help a
 * person write something real; dropping it into a template would manufacture a
 * closeness nobody earned.
 */
function anniversary(payload: Record<string, unknown>): RenderedBody | null {
  const name = str(payload, "clientName");
  const address = str(payload, "address");
  const agent = str(payload, "agentName");
  const replyTo = str(payload, "replyTo");
  const years = num(payload, "years");
  if (!name || !address) return null;

  const span = years === 1 ? "A year ago this week" : `${years} years ago this week`;

  const lines = [
    `${name} —`,
    `${span} you got the keys to ${address}.`,
    `No news and nothing to sign. ${agent} just wanted to mark it.`,
    "If you ever want to know what the house might be worth now, or you know somebody trying to work out whether to move, reply to this. That is the whole message.",
  ];

  return {
    text: lines.join("\n\n"),
    html: `<div style="${WRAP}">\n  ${paragraphs(lines)}\n</div>`,
    replyTo,
  };
}

/* ------------------------------------------------------------------ *
 * Open house: three emails, and then it stops.
 *
 * The visitor is not a past client. They walked through a house on a
 * Saturday and wrote down an email address, and everything below is
 * written to be worth the interruption at that level of relationship
 * and no more. So: no market commentary, no "homes like this are
 * moving fast", no invented enthusiasm about the property. Every fact
 * in the second one is a field copied off the listing row.
 *
 * The footer sentence is overridden on all three, because the default
 * one says they have worked with Leslie Cain Realty and they have not.
 * ------------------------------------------------------------------ */

const OH_CONSENT_REASON =
  "You are receiving this because you signed in at a Leslie Cain Realty open house and asked to hear from us.";

function ohShared(payload: Record<string, unknown>) {
  return {
    first: str(payload, "firstName") || "there",
    address: str(payload, "address"),
    city: str(payload, "city"),
    agent: str(payload, "agentName"),
    phone: str(payload, "agentPhone"),
    replyTo: str(payload, "replyTo"),
    listingUrl: str(payload, "listingUrl"),
    iabsUrl: str(payload, "iabsUrl"),
  };
}

/**
 * Same evening. Thanks, and a door left open.
 *
 * It asks for nothing. The only job of the first email is to put a name and a
 * phone number in their inbox while they still remember the face.
 */
function ohThanks(payload: Record<string, unknown>): RenderedBody | null {
  const v = ohShared(payload);
  if (!v.address) return null;

  const lines = [
    `${v.first} —`,
    `Thank you for coming through ${v.address}. It was good to have you.`,
    `If anything about the house is still on your mind — what the taxes run, what the street is like on a weekday, whether the sellers would look at an offer — reply to this. It comes to me, not to a desk.`,
    signature(v.agent, v.phone),
  ];

  const text = [
    ...lines,
    "",
    v.listingUrl ? `The listing: ${v.listingUrl}` : "",
    v.iabsUrl ? `Information About Brokerage Services: ${v.iabsUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    text,
    html: `<div style="${WRAP}">
  ${paragraphs(lines)}
  ${
    v.listingUrl
      ? `<p style="margin:22px 0"><a href="${esc(v.listingUrl)}" style="${BUTTON}">See the listing</a></p>`
      : ""
  }
  ${
    v.iabsUrl
      ? `<p style="margin:0;font-size:12px"><a href="${esc(v.iabsUrl)}" style="color:#8A1717">Information About Brokerage Services</a></p>`
      : ""
  }
</div>`,
    replyTo: v.replyTo,
    consentReason: OH_CONSENT_REASON,
  };
}

/**
 * Two days later. The house, written down.
 *
 * Nothing here is characterised. The price, the counts and the square footage
 * are fields off the listing row, and the paragraph is the listing's own
 * description — our copy about our listing, not a new claim invented for an
 * email. If a field is blank it is left out rather than guessed at.
 */
function ohHouse(payload: Record<string, unknown>): RenderedBody | null {
  const v = ohShared(payload);
  const price = str(payload, "price");
  const facts = list(payload, "facts");
  const description = str(payload, "description");
  if (!v.address) return null;

  const open = [
    `${v.first} —`,
    `Here is ${v.address} written down, so you are not going off memory.`,
  ];
  const spec = [price, facts.join(" · ")].filter(Boolean);
  const close = [
    description,
    "That is straight off the listing. If you want the survey, the tax figures or the seller's disclosure, reply and I will send them over — no obligation attached to any of it.",
    signature(v.agent, v.phone),
  ].filter(Boolean);

  return {
    text: [...open, ...spec, ...close, v.listingUrl ? `The listing: ${v.listingUrl}` : ""]
      .filter(Boolean)
      .join("\n\n"),
    html: `<div style="${WRAP}">
  ${paragraphs(open)}
  ${
    spec.length
      ? `<div style="margin:0 0 14px;padding:14px 16px;border-left:3px solid #8A1717;background:#faf6f5">${spec
          .map((line) => `<div style="margin:2px 0">${esc(line)}</div>`)
          .join("")}</div>`
      : ""
  }
  ${paragraphs(close)}
  ${
    v.listingUrl
      ? `<p style="margin:22px 0"><a href="${esc(v.listingUrl)}" style="${BUTTON}">See the listing</a></p>`
      : ""
  }
</div>`,
    replyTo: v.replyTo,
    consentReason: OH_CONSENT_REASON,
  };
}

/**
 * Five days later, and the last one.
 *
 * It says so out loud. A follow-up sequence that does not announce its own end
 * is just a slower way of being ignored, and telling somebody "this is the last
 * one unless you want more" is the difference between a person and a funnel.
 */
function ohNext(payload: Record<string, unknown>): RenderedBody | null {
  const v = ohShared(payload);
  if (!v.address) return null;

  const where = v.city ? ` in ${v.city}` : "";
  const lines = [
    `${v.first} —`,
    `Last one from me about ${v.address}, unless you want more.`,
    `If you would like to walk it again without a crowd in it, say the word and I will set that up. If it is not the one, tell me what was wrong with it — that is more use to me than a yes, and it is how I find you the right one${where}.`,
    "And if you have decided to sit tight for a while, that is a perfectly good answer. I will leave you to it.",
    signature(v.agent, v.phone),
  ];

  return {
    text: lines.join("\n\n"),
    html: `<div style="${WRAP}">\n  ${paragraphs(lines)}\n</div>`,
    replyTo: v.replyTo,
    consentReason: OH_CONSENT_REASON,
  };
}

const REGISTRY: Record<
  string,
  (payload: Record<string, unknown>) => RenderedBody | null
> = {
  plain,
  review_request: reviewRequest,
  anniversary,
  oh_thanks: ohThanks,
  oh_house: ohHouse,
  oh_next: ohNext,
};

export function renderQueued(
  template: string,
  payload: Record<string, unknown>,
): RenderedBody | null {
  const render = REGISTRY[template];
  if (!render) return null;
  return render(payload ?? {});
}

export function knownTemplates(): string[] {
  return Object.keys(REGISTRY);
}
