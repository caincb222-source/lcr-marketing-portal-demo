import "server-only";
import { deliver } from "@/lib/mail/send";
import { CODE_TEMPLATE } from "@/lib/auth/throttle";
import { CODE_TTL_MINUTES } from "@/lib/auth/codes";

/**
 * The code, in an email that is trying to do exactly one thing.
 *
 * Operational class, which means it ignores the suppression list and the
 * relationship budget. Both are right: an agent who opted out of anniversary
 * notes must still be able to sign in, and a sign-in code that failed because a
 * batch got there first would be the most infuriating possible bug.
 *
 * It is also transactional rather than commercial — the person asked for it
 * thirty seconds ago — so it carries no unsubscribe link and no postal address,
 * and CAN-SPAM's commercial-mail requirements do not attach to it.
 */

const WRAP =
  "max-width:520px;margin:0 auto;font:400 15px/1.6 Arial,sans-serif;color:#1a1a1a";

export async function sendSignInCode(
  email: string,
  agentName: string,
  code: string,
): Promise<{ ok: boolean; reason?: string }> {
  const first = (agentName ?? "").trim().split(/\s+/)[0] || "there";
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;

  const text = [
    `${first} —`,
    `Your sign-in code for the Marketing Studio is ${spaced}.`,
    `It works for ${CODE_TTL_MINUTES} minutes, and only in the browser you asked from.`,
    "If you did not ask for this, nothing has happened and you can ignore it. Nobody can sign in without the code, and the code only works on the screen that requested it.",
    "Leslie Cain Realty",
  ].join("\n\n");

  const html = `<div style="${WRAP}">
  <p style="margin:0 0 14px">${first} &mdash;</p>
  <p style="margin:0 0 8px">Your sign-in code for the Marketing Studio:</p>
  <p style="margin:0 0 18px;font:700 34px/1.2 Arial,sans-serif;letter-spacing:8px;color:#8A1717">${code}</p>
  <p style="margin:0 0 14px">It works for ${CODE_TTL_MINUTES} minutes, and only in the browser you asked from.</p>
  <p style="margin:0 0 14px;color:#6b6360;font-size:13px">If you did not ask for this, nothing has happened and you can ignore it. Nobody can sign in without the code, and the code only works on the screen that requested it.</p>
  <p style="margin:22px 0 0;font-size:12px;color:#6b6360"><strong style="color:#1a1a1a">Leslie Cain Realty</strong></p>
</div>`;

  const outcome = await deliver({
    to: email,
    cls: "operational",
    template: CODE_TEMPLATE,
    subject: `${spaced} is your Marketing Studio code`,
    /* The code stays out of the sheet. It is in the subject on purpose — a
       phone shows it in the notification without anything being opened — but
       the audit row only needs to know a code went to this person and landed. */
    logSubject: "Sign-in code",
    text,
    html,
    /* Never the code itself. The send log is readable by anyone who can read
       the sheet, and a log of live codes would undo the whole design. */
    reference: "signin",
  });

  return outcome.ok ? { ok: true } : { ok: false, reason: outcome.reason };
}
