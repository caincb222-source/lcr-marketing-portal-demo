import { verifyUnsubscribeToken } from "@/lib/mail/unsubscribe";
import { suppress } from "@/lib/mail/suppression";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The opt-out.
 *
 * GET shows a page with a button. POST is what actually stops the mail.
 *
 * That split is deliberate. Corporate mail scanners follow every link in a
 * message before a human sees it, so a GET that unsubscribes on load quietly
 * opts people out who never clicked anything. The List-Unsubscribe header
 * points at the POST, which is what Gmail and Apple Mail use for their built-in
 * one-click button, so the convenient path is still one action for the reader.
 */

function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} · Leslie Cain Realty</title>
<style>
  :root { color-scheme: light; }
  body { margin:0; background:#FAF8F7; color:#191313;
         font:400 16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;
         display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
  .card { background:#fff; border:1px solid #E2DAD7; border-radius:6px; max-width:520px; width:100%;
          padding:34px 32px 30px; box-shadow:0 1px 2px rgba(25,19,19,.05),0 8px 24px -16px rgba(25,19,19,.3); }
  .rule { width:44px; height:3px; background:#8A1717; margin-bottom:18px; }
  h1 { font-size:22px; line-height:1.25; margin:0 0 10px; letter-spacing:-.01em; }
  p { margin:0 0 14px; color:#4A403E; }
  .addr { font-family:ui-monospace,Menlo,Consolas,monospace; font-size:14px; color:#191313;
          background:#F2EEEC; border:1px solid #EDE7E5; border-radius:4px; padding:8px 11px;
          display:inline-block; margin-bottom:18px; word-break:break-all; }
  button { font:600 13px/1 inherit; letter-spacing:.09em; text-transform:uppercase;
           background:#8A1717; color:#fff; border:0; border-radius:4px; padding:15px 26px; cursor:pointer; }
  button:hover { background:#731313; }
  button:focus-visible { outline:2px solid #191313; outline-offset:2px; }
  .foot { margin:24px 0 0; padding-top:16px; border-top:1px solid #EDE7E5;
          font-size:13px; color:#7A6E6B; }
  .foot b { color:#4A403E; }
</style>
</head><body>
<main class="card">
  <div class="rule"></div>
  ${body}
  <p class="foot"><b>Leslie Cain Realty</b> · Broker: Leslie Cain · lesliecainrealty.com<br>
  Offices in Tyler and Lindale, Texas</p>
</main>
</body></html>`;

  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function problem(reason: string): Response {
  const message =
    reason === "expired"
      ? "This link has expired. Reply to any email from us and we will take you off the list by hand."
      : "This link is not valid. Reply to any email from us and we will take you off the list by hand.";
  return page(
    "Link not valid",
    `<h1>We could not read that link</h1><p>${esc(message)}</p>`,
    400,
  );
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const verified = verifyUnsubscribeToken(token);
  if (!verified.ok) return problem(verified.reason);

  return page(
    "Unsubscribe",
    `<h1>Stop emails to this address?</h1>
     <p class="addr">${esc(verified.email)}</p>
     <p>This stops every marketing and follow-up email from Leslie Cain Realty, from all of our agents — not just the one who wrote to you.</p>
     <p>You will still hear from us about anything you are actively working on with us, such as a transaction in progress.</p>
     <form method="post">
       <input type="hidden" name="token" value="${esc(token)}">
       <button type="submit">Unsubscribe me</button>
     </form>`,
  );
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  let token = url.searchParams.get("token") ?? "";

  // The form posts a body; the List-Unsubscribe one-click header posts to the
  // URL with the token already on it. Accept both.
  if (!token) {
    try {
      const form = await request.formData();
      token = String(form.get("token") ?? "");
    } catch {
      token = "";
    }
  }

  const verified = verifyUnsubscribeToken(token);
  if (!verified.ok) return problem(verified.reason);

  try {
    await suppress({
      email: verified.email,
      reason: "unsubscribed",
      source: "unsubscribe_link",
    });
  } catch (caught) {
    console.error("Unsubscribe write failed:", caught);
    return page(
      "Something went wrong",
      `<h1>We could not save that just now</h1>
       <p>Please try again in a minute. If it keeps failing, reply to any email from us and we will take you off the list by hand.</p>`,
      500,
    );
  }

  return page(
    "Unsubscribed",
    `<h1>Done — you are off the list</h1>
     <p class="addr">${esc(verified.email)}</p>
     <p>We will not send marketing or follow-up email to this address again. Nothing else needs doing.</p>`,
  );
}
