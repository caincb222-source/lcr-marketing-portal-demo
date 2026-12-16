import { verifyApprovalToken, ApprovalSecretMissingError } from "@/lib/approval";
import { completeRequest, readRequestRow } from "@/lib/worker";
import { getServices } from "@/lib/data";
import { sendAgentDelivery } from "@/lib/notify";
import { filenameFromUrl, unpackUrls } from "@/lib/flyers/output";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/approve?token=...
 *
 * The one door between a rendered flyer and the agent's inbox.
 *
 * Single use is enforced by state, not by the token: the row must still be
 * `awaiting_approval`. A second click, a forwarded email, or a mail client
 * pre-fetching the link a second time all land on "already handled" rather
 * than sending the flyer twice.
 */

function page(title: string, body: string, tone: "ok" | "warn" = "ok"): Response {
  const accent = tone === "ok" ? "#8A1717" : "#111111";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<style>
  body{margin:0;background:#faf8f7;color:#1a1a1a;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;min-height:100dvh;align-items:center;justify-content:center;padding:24px}
  .card{background:#fff;border:1px solid #e2dcda;max-width:520px;width:100%;padding:32px}
  h1{font-family:Georgia,"Times New Roman",serif;font-size:22px;margin:0 0 6px;color:${accent}}
  .rule{width:48px;height:2px;background:${accent};margin:10px 0 18px}
  p{margin:0 0 12px;line-height:1.55;font-size:15px}
  .muted{color:#6b6360;font-size:13px}
  a{color:#8A1717}
</style></head><body><div class="card">
<h1>${title}</h1><div class="rule"></div>${body}
<p class="muted">Leslie Cain Realty · Marketing Studio</p>
</div></body></html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Route handlers don't inherit the layout's metadata, so the site-wide
      // noindex posture is restated here in both the tag and the header.
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";

  let verified;
  try {
    verified = verifyApprovalToken(token);
  } catch (caught) {
    if (caught instanceof ApprovalSecretMissingError) {
      return page(
        "Not configured",
        "<p>Approval links aren't set up on this deployment yet. Nothing was sent.</p>",
        "warn",
      );
    }
    throw caught;
  }

  if (!verified.ok) {
    const reason =
      verified.reason === "expired"
        ? "That approval link has expired. Re-run the fulfillment pass to get a fresh one."
        : "That approval link isn't valid. Nothing was sent.";
    return page("Link not valid", `<p>${reason}</p>`, "warn");
  }

  const { requestId, action } = verified;

  const row = await readRequestRow(requestId);
  if (!row) {
    return page(
      "Not found",
      `<p>No request under <strong>${requestId}</strong>. Nothing was sent.</p>`,
      "warn",
    );
  }

  if (row.status !== "awaiting_approval") {
    return page(
      "Already handled",
      `<p><strong>${requestId}</strong> is already marked <strong>${row.status || "unknown"}</strong>, so this link has been used or superseded.</p>
       <p>Nothing was sent just now.</p>`,
      "warn",
    );
  }

  const origin = (process.env.PUBLIC_SITE_URL ?? new URL(request.url).origin).replace(/\/+$/, "");
  const statusUrl = `${origin}/status/${requestId}`;

  if (action === "reject") {
    await completeRequest(requestId, {
      status: "failed",
      notes: "rejected by marketing desk",
    });
    return page(
      "Rejected",
      `<p><strong>${requestId}</strong> is marked rejected. The agent was <strong>not</strong> emailed.</p>
       <p>They'll see "this one got stuck" on their <a href="${statusUrl}">status page</a> and know to check with you.</p>`,
      "warn",
    );
  }

  const services = await getServices();
  const serviceName =
    services.find((entry) => entry.service_id === row.service)?.display_name ||
    row.service;

  // The PNG lives in Blob; fetch it back so the agent gets an attachment, not
  // just a link. A Blob miss still delivers the link rather than failing.
  // A request can hold more than one file - the social pack stores three - so
  // output_url may carry several URLs. Fetch each; one miss does not sink the
  // rest, and no files at all still delivers the links.
  const storedUrls = unpackUrls(row.output_url);
  const fetched: { filename: string; bytes: Buffer }[] = [];
  for (const url of storedUrls) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        fetched.push({
          filename: filenameFromUrl(url, `${row.service}-${requestId}`),
          bytes: Buffer.from(await response.arrayBuffer()),
        });
      }
    } catch (caught) {
      console.error(`Could not re-fetch ${url} for ${requestId}:`, caught);
    }
  }
  const png = fetched[0]?.bytes ?? Buffer.alloc(0);

  // Without a Blob URL there is nothing to re-fetch, and a 0-byte attachment
  // is worse than none — it looks like a corrupt file to the agent. Send the
  // link-only version instead and say so.
  if (fetched.length === 0 && storedUrls.length === 0) {
    return page(
      "Nothing to send",
      `<p>The flyer for <strong>${requestId}</strong> has no stored file, so there is nothing to attach.</p>
       <p>This usually means Blob storage was unavailable when it rendered. Re-run the fulfillment pass to rebuild it; the request has been left in review.</p>`,
      "warn",
    );
  }

  const sent = await sendAgentDelivery({
    requestId,
    serviceName,
    agentName: row.agent_name,
    agentEmail: row.agent_email,
    listing: row.listing_address || row.listing_mls_id,
    flyerUrl: row.output_url,
    statusUrl,
    png,
    filename: fetched[0]?.filename ?? `${row.service}-${requestId}.png`,
    extraFiles: fetched.slice(1),
  });

  if (!sent) {
    return page(
      "Could not send",
      `<p>The flyer for <strong>${requestId}</strong> could not be emailed to ${row.agent_email}.</p>
       <p>The request has been left in review so you can click approve again once mail is working.</p>`,
      "warn",
    );
  }

  await completeRequest(requestId, {
    status: "complete",
    output_url: row.output_url,
    notes: `approved by marketing desk ${new Date().toISOString()} · sent to ${row.agent_email}`,
  });

  return page(
    "Sent",
    `<p>The ${serviceName} is on its way to <strong>${row.agent_name}</strong> at ${row.agent_email}, with you bcc'd.</p>
     <p><strong>${requestId}</strong> is marked complete and the agent's <a href="${statusUrl}">status page</a> now shows the download.</p>`,
  );
}
