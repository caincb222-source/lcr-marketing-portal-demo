import "server-only";
import type { QueueItem } from "@/lib/mail/queue";
import { siteOrigin } from "@/lib/mail/send";
import { BRAND } from "@/lib/brand";
import type { OpenHouseVisit } from "@/lib/openhouse/data";
import type { Agent, Listing } from "@/lib/types";

/**
 * The three emails a visitor gets, and the rules about when they do not.
 *
 * Nothing here sends. It builds queue rows, which the drain picks up against
 * the same daily ceiling, the same suppression list and the same unsubscribe
 * footer as everything else. Queueing rather than sending also means the
 * wording can still be corrected between the open house and Monday morning.
 *
 * Three, and then it stops. There is no fourth, and no way to add one without
 * editing this file, which is deliberate: the difference between a follow-up
 * and a nuisance is entirely a question of when it ends.
 */

/** Late enough that they are home rather than still in the driveway. */
const THANKS_AFTER_MINUTES = 90;
const HOUSE_AFTER_DAYS = 2;
const NEXT_AFTER_DAYS = 5;

export function sequenceEnabled(): boolean {
  return (
    (process.env.OPEN_HOUSE_SEQUENCE_ENABLED ?? "").trim().toLowerCase() ===
    "true"
  );
}

export type SequencePlan = {
  queue: boolean;
  /** The sentence written into the visit row. */
  note: string;
  reason: string;
};

export type SequenceDecision =
  | { queue: true; note: string; reason: string; items: QueueItem[] }
  | { queue: false; note: string; reason: string };

/**
 * Whether this visitor should hear from us, decided from the answers alone.
 *
 * Split out from buildSequence because the visit row has to be written first —
 * the row is the ownership record and must not wait on anything — and the row
 * carries the sentence explaining what we chose. Both paths run the same three
 * checks, so they cannot drift apart.
 */
export function sequencePlan(input: {
  hasAgent: boolean;
  consent: boolean;
}): SequencePlan {
  if (input.hasAgent) {
    return {
      queue: false,
      reason: "working_with_an_agent",
      note: "not queued — they are working with another agent",
    };
  }
  if (!input.consent) {
    return {
      queue: false,
      reason: "no_opt_in",
      note: "not queued — they did not opt in",
    };
  }
  if (!sequenceEnabled()) {
    return {
      queue: false,
      reason: "switched_off",
      note: "not queued — the visitor sequence is switched off",
    };
  }
  return { queue: true, reason: "queued", note: "sequence queued" };
}

function at(from: Date, ms: number): string {
  return new Date(from.getTime() + ms).toISOString();
}

function firstWord(name: string): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0];
}

/**
 * Only what the record actually says.
 *
 * Every line here is a field copied off the listing row. Nothing is
 * characterised, nothing is described as charming or rare or a great value, and
 * no number is offered that we did not get from the feed. An email about
 * somebody's biggest purchase is the last place to start improvising.
 */
function factLines(listing: Listing): string[] {
  const facts: string[] = [];
  if ((listing.beds ?? "").trim()) facts.push(`${listing.beds} bedrooms`);
  if ((listing.baths ?? "").trim()) facts.push(`${listing.baths} baths`);
  if ((listing.sqft ?? "").trim()) facts.push(`${listing.sqft} square feet`);
  if ((listing.lot_size ?? "").trim()) facts.push(`${listing.lot_size} acres`);
  if (facts.length === 0 && (listing.property_type ?? "").trim()) {
    facts.push(listing.property_type);
  }
  return facts;
}

/**
 * Decide what this visitor should hear from us, if anything.
 *
 * Two of the three ways this returns nothing are the important ones:
 *
 *   - They told us they are already working with an agent. That person has a
 *     client; we have a visitor. Marketing to them anyway is the thing our own
 *     agents would be furious about if another brokerage did it to them, and no
 *     lead is worth being that brokerage.
 *
 *   - They did not tick the box. The row is still written — knowing who came
 *     through our open house is a business record — but a record is not
 *     permission, and the two are kept separate on purpose.
 */
export function buildSequence(
  visit: OpenHouseVisit,
  /** Null when the listing is no longer one we are carrying. */
  listing: Listing | null,
  host: Agent | null,
  now: Date = new Date(),
): SequenceDecision {
  const plan = sequencePlan({
    hasAgent: visit.has_agent === "yes",
    consent: Boolean(visit.consent),
  });
  if (!plan.queue) {
    return { queue: false, note: plan.note, reason: plan.reason };
  }

  const agentName = (host?.agent_name ?? visit.host_agent ?? "").trim();
  const shared = {
    visitorName: visit.visitor_name,
    firstName: firstWord(visit.visitor_name),
    address: visit.address,
    city: visit.city,
    agentName,
    agentPhone: (host?.phone ?? "").trim(),
    /* So a reply lands on the agent who actually shook their hand, rather than
       on the marketing desk. */
    replyTo: (host?.email ?? "").trim(),
    /* Absolute: a relative path is fine in a page and useless in an inbox. */
    listingUrl: `${siteOrigin()}/l/${encodeURIComponent(visit.mls_id)}`,
    /* 22 TAC 531.20 wants the Information About Brokerage Services notice put
       in front of a consumer at the first substantive communication. An open
       house sign-in is arguably exactly that, so it goes in the first email
       rather than only in a page footer somebody has already navigated away
       from. */
    iabsUrl: `${siteOrigin()}${BRAND.iabsUrl}`,
  };

  const items: QueueItem[] = [
    {
      to: visit.email,
      cls: "relationship",
      template: "oh_thanks",
      subject: `Thank you for coming by ${visit.address}`,
      reference: `visit:${visit.visit_id}:thanks`,
      sendAfter: at(now, THANKS_AFTER_MINUTES * 60 * 1000),
      payload: { ...shared },
    },
    /* The middle one describes the property, so it only exists while the
       property is ours to describe. Thanking somebody for coming by and asking
       what they thought are true whatever happened to the listing. */
    ...(listing
      ? [
          {
            to: visit.email,
            cls: "relationship" as const,
            template: "oh_house",
            subject: `${visit.address} — the details`,
            reference: `visit:${visit.visit_id}:house`,
            sendAfter: at(now, HOUSE_AFTER_DAYS * 24 * 60 * 60 * 1000),
            payload: {
              ...shared,
              price: (listing.list_price ?? "").trim(),
              facts: factLines(listing),
              description: (listing.description ?? "").trim().slice(0, 900),
            },
          },
        ]
      : []),
    {
      to: visit.email,
      cls: "relationship",
      template: "oh_next",
      subject: `Anything I can do, ${firstWord(visit.visitor_name)}?`,
      reference: `visit:${visit.visit_id}:next`,
      sendAfter: at(now, NEXT_AFTER_DAYS * 24 * 60 * 60 * 1000),
      payload: { ...shared },
    },
  ];

  return { queue: true, note: plan.note, reason: plan.reason, items };
}
