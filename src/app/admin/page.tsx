import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminFromCookies } from "@/lib/auth/require";
import { overview, type QueuedRequest } from "@/lib/admin/data";
import NotConnected from "@/components/NotConnected";
import { isSheetConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Desk · LCR Marketing Studio",
  robots: { index: false, follow: false },
};

function when(iso: string): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  return new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function waitingDays(iso: string): number | null {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  return Math.floor((Date.now() - at) / (24 * 60 * 60 * 1000));
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-lcr-black">
        {title}
      </h2>
      {note && <p className="mt-1 text-sm text-lcr-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function RequestRow({ request }: { request: QueuedRequest }) {
  const waited = waitingDays(request.submitted_at);
  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-3">
        <Link
          href={`/status/${encodeURIComponent(request.request_id)}`}
          className="font-semibold text-lcr-black underline decoration-lcr-line underline-offset-2"
        >
          {request.listing || request.service}
        </Link>
        <span className="flex-none text-xs text-lcr-muted">
          {when(request.submitted_at)}
          {waited !== null && waited >= 3 ? ` · ${waited}d` : ""}
        </span>
      </div>
      <p className="text-sm text-lcr-ink">
        {request.service}
        {request.agent_name ? ` · ${request.agent_name}` : ""}
      </p>
      {request.notes && (
        <p className="mt-1 text-xs text-lcr-muted">{request.notes}</p>
      )}
    </li>
  );
}

/**
 * The desk.
 *
 * Everything an agent cannot see: what the whole brokerage is waiting on, who
 * has been logging closings, and which open houses collected anything.
 *
 * It is read-only on purpose. Approving a proof still happens through the
 * signed link in the email, one at a time, because a page that could wave
 * eleven of them through at once would quietly become the way they all get
 * approved — and the review gate is the only reason anything here is
 * trustworthy.
 */
export default async function AdminPage() {
  if (!isSheetConfigured()) return <NotConnected />;

  const identity = await adminFromCookies();
  /* Not 403. Somebody who is not an admin has no business learning that this
     page exists at all. */
  if (!identity) notFound();

  const data = await overview();
  const oldest = data.awaitingApproval.length
    ? waitingDays(
        data.awaitingApproval[data.awaitingApproval.length - 1].submitted_at,
      )
    : null;

  return (
    <div className="mx-auto w-full">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-lcr-black sm:text-4xl">
        Desk
      </h1>
      <div className="mt-3 h-[3px] w-12 bg-lcr-red" />
      <p className="mt-6 max-w-prose text-lcr-ink">
        Everything across the brokerage, {identity.agent_name} — not just your
        own. Read-only: approving a proof still happens through the link in its
        email.
      </p>

      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            k: "Waiting on you",
            v: data.awaitingApproval.length,
            warn: data.awaitingApproval.length > 0,
          },
          { k: "In flight", v: data.inFlight.length, warn: false },
          { k: "Failed", v: data.failed.length, warn: data.failed.length > 0 },
          { k: "Clients logged", v: data.closings.total, warn: false },
        ].map((tile) => (
          <div
            key={tile.k}
            className="border border-lcr-line bg-lcr-white px-4 py-4"
          >
            <p
              className={`font-[family-name:var(--font-display)] text-3xl ${
                tile.warn ? "text-lcr-red" : "text-lcr-black"
              }`}
            >
              {tile.v}
            </p>
            <p className="mt-1 text-xs tracking-[0.1em] text-lcr-muted uppercase">
              {tile.k}
            </p>
          </div>
        ))}
      </div>

      <Section
        title="Waiting on your approval"
        note={
          data.awaitingApproval.length === 0
            ? "Nothing. The queue is clear."
            : oldest !== null && oldest >= 7
              ? `The oldest has been waiting ${oldest} days. Each one is a piece an agent is still expecting.`
              : "Each one is a piece an agent is still expecting."
        }
      >
        {data.awaitingApproval.length > 0 && (
          <ul className="divide-y divide-lcr-line border border-lcr-line bg-lcr-white px-5">
            {data.awaitingApproval.map((request) => (
              <RequestRow key={request.request_id} request={request} />
            ))}
          </ul>
        )}
      </Section>

      {data.failed.length > 0 && (
        <Section
          title="Failed"
          note="These produced nothing. Worth a look before the agent asks."
        >
          <ul className="divide-y divide-lcr-line border border-lcr-line bg-lcr-white px-5">
            {data.failed.map((request) => (
              <RequestRow key={request.request_id} request={request} />
            ))}
          </ul>
        </Section>
      )}

      {data.inFlight.length > 0 && (
        <Section title="In flight" note="Ordered, not yet rendered.">
          <ul className="divide-y divide-lcr-line border border-lcr-line bg-lcr-white px-5">
            {data.inFlight.map((request) => (
              <RequestRow key={request.request_id} request={request} />
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="Open houses"
        note="The last six weeks, and what each one collected."
      >
        {data.openHouses.length === 0 ? (
          <p className="border border-lcr-line bg-lcr-white px-5 py-4 text-sm text-lcr-muted">
            None yet.
          </p>
        ) : (
          <ul className="divide-y divide-lcr-line border border-lcr-line bg-lcr-white px-5">
            {data.openHouses.map((house) => (
              <li key={house.code} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-semibold text-lcr-black">{house.address}</p>
                  <p className="flex-none text-xs text-lcr-muted">
                    {house.visits} in · {house.optedIn} opted in
                  </p>
                </div>
                <p className="text-xs text-lcr-muted">
                  {[house.city, house.host, house.held_on || when(house.created_at)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Clients logged"
        note="The one thing in this system a person has to type, so worth knowing who is doing it."
      >
        {data.closings.total === 0 ? (
          <p className="border border-lcr-line bg-lcr-white px-5 py-4 text-sm text-lcr-muted">
            Nobody has recorded a client yet.
          </p>
        ) : (
          <div className="border border-lcr-line bg-lcr-white px-5 py-4">
            <p className="text-sm text-lcr-ink">
              {data.closings.byAgent
                .map((entry) => `${entry.agent} (${entry.count})`)
                .join(" · ")}
            </p>
            <ul className="mt-4 divide-y divide-lcr-line">
              {data.closings.recent.map((client) => (
                <li key={`${client.recorded_at}-${client.client_name}`} className="py-2">
                  <p className="text-sm text-lcr-black">
                    <span className="font-semibold">{client.client_name}</span>
                    {client.address ? ` — ${client.address}` : ""}
                  </p>
                  <p className="text-xs text-lcr-muted">
                    {[client.recorded_by, when(client.recorded_at)]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section
        title="Mail today"
        note="Resend allows a fixed number a day, and that ceiling — not the monthly one — is what a batch runs into."
      >
        <p className="border border-lcr-line bg-lcr-white px-5 py-4 text-sm text-lcr-ink">
          <span className="font-semibold text-lcr-black">
            {data.mail.sentToday}
          </span>{" "}
          sent of {data.mail.cap}. Follow-ups and open-house sequences may use{" "}
          {data.mail.relationshipBudget}; the rest is held back so a proof to you
          can never fail because a batch got there first.
        </p>
      </Section>
    </div>
  );
}
