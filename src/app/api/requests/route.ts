import { NextResponse } from "next/server";
import { createRequest, findListing, getServices } from "@/lib/data";
import { currentIdentity, signedOut, withFreshSession } from "@/lib/auth/require";
import {
  clientIp,
  isOverSubmissionLimit,
  recordSubmission,
  tooManyAttempts,
} from "@/lib/rate-limit";
import { SheetNotConfiguredError } from "@/lib/sheets";
import type { ExtraField } from "@/lib/types";
import { notifyNewRequest } from "@/lib/notify";
import { DEFAULT_VARIANT, isValidVariant } from "@/lib/templates/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_MAX_LENGTH = 300;

const BUSY =
  "That's a lot of orders in a short stretch. Give it an hour, or ping the marketing desk if you need a batch.";

type Body = {
  service_id?: unknown;
  listing_mls_id?: unknown;
  extra_fields?: unknown;
  template_variant?: unknown;
};

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Keep only the fields this service actually declared, so a hand-crafted POST
 * can't stuff arbitrary keys into the sheet cell the worker reads.
 */
function collectExtras(
  declared: ExtraField[],
  submitted: unknown,
): { values: Record<string, string>; error: string | null } {
  const values: Record<string, string> = {};
  const source =
    typeof submitted === "object" && submitted !== null
      ? (submitted as Record<string, unknown>)
      : {};

  for (const field of declared) {
    const raw = asString(source[field.name]).slice(
      0,
      field.maxLength ?? DEFAULT_MAX_LENGTH,
    );

    if (field.required && !raw) {
      return { values, error: `${field.label} is needed.` };
    }
    if (raw) values[field.name] = raw;
  }

  return { values, error: null };
}

/**
 * Order a piece of marketing.
 *
 * The agent's name and email used to come out of this request body, checked
 * against the roster — which proves the name belongs to somebody at LCR and
 * nothing whatever about who is typing. They now come from the signed-in
 * session and the body is not consulted for them at all. That, rather than the
 * removal of the dropdown, is what stops one agent ordering a flyer carrying
 * another agent's face and phone number.
 */
export async function POST(request: Request) {
  const identity = await currentIdentity(request);
  if (!identity) return signedOut();

  /* Staff run this system; they are not licensed and must never appear on a
     piece of marketing, so they cannot order one. */
  if (identity.role === "staff") {
    return fail(
      "Marketing is ordered by the agent it will carry. Sign in as an agent to order a piece.",
      403,
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail("We couldn't read that request.", 400);
  }

  const ip = clientIp(request.headers);

  // Loose ceiling on raw calls so junk traffic can't hammer the route for
  // free. Deliberately separate from the order limit below.
  if (tooManyAttempts(ip)) return fail(BUSY, 429);

  const serviceId = asString(body.service_id);
  const mlsId = asString(body.listing_mls_id);
  const requestedVariant = asString(body.template_variant);

  const agentEmail = identity.email;

  // Checked but NOT recorded here -- a run of validation errors must never
  // use up someone's order budget.
  if (isOverSubmissionLimit(ip, agentEmail)) return fail(BUSY, 429);

  try {
    const services = await getServices();
    const service = services.find((entry) => entry.service_id === serviceId);

    if (!service || service.status !== "live") {
      return fail("That piece isn't available to request right now.", 404);
    }

    let listingAddress = "";
    if (service.listing_source !== "none") {
      const listing = await findListing(service.listing_source, mlsId);
      if (!listing) {
        return fail(
          "We couldn't find that listing. Pick it from the list so we grab the right one.",
          400,
        );
      }
      listingAddress = [listing.address, listing.city, listing.state]
        .filter(Boolean)
        .join(", ");
    }

    const extras = collectExtras(service.required_fields, body.extra_fields);
    if (extras.error) return fail(extras.error, 400);

    const created = await createRequest({
      service: service.service_id,
      listing_mls_id: mlsId,
      listing_address: listingAddress,
      // The roster's canonical spelling, straight off the session -- the
      // fulfillment worker looks up phone and headshot by this exact name.
      agent_name: identity.agent_name,
      agent_email: agentEmail,
      extra_fields: extras.values,
      // An unrecognised or absent variant isn't worth rejecting an order over:
      // links predating the gallery have none. Validated here as well as in the
      // form, since the form isn't the only thing that can POST.
      template_variant: isValidVariant(service.service_id, requestedVariant)
        ? requestedVariant
        : DEFAULT_VARIANT,
    });

    // Only a real, written order counts against the limit.
    recordSubmission(ip, agentEmail);

    // Awaited on purpose. A serverless function can be frozen the moment it
    // returns, so a floating promise here gets killed before the mail leaves.
    // notifyNewRequest never throws, so awaiting it cannot fail a submission.
    await notifyNewRequest({
      requestId: created.request_id,
      agentName: identity.agent_name,
      agentEmail,
      serviceName: service.display_name || service.service_id,
      listing: listingAddress || mlsId,
      statusUrl: new URL("/status/" + created.request_id, request.url).toString(),
    });

    return withFreshSession(
      NextResponse.json({ request_id: created.request_id }, { status: 201 }),
      identity,
    );
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return fail(
        "The studio isn't connected to its data yet. Let the marketing desk know.",
        503,
      );
    }
    console.error("Request submission failed:", caught);
    return fail(
      "Something went sideways on our end. Give it another go in a minute.",
      500,
    );
  }
}
