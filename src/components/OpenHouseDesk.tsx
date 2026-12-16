"use client";

import { useCallback, useEffect, useState } from "react";
import Typeahead, { type TypeaheadOption } from "@/components/Typeahead";
import SignedInAs, { SignInWall, useMe } from "@/components/SignedInAs";

/**
 * The agent's side of an open house.
 *
 * Two minutes on Friday: pick the house, get a code. Then a live list of who
 * has signed in, so the agent standing in the kitchen can see the name of the
 * couple who just walked out, and a CSV when it is over.
 *
 * The desk link carries a signed token the sign-in page never shows, because
 * everyone who came through the house knows the code and none of them should be
 * able to read back everybody else's phone number.
 *
 * Whose open house it is comes off the session. That is the point of the whole
 * feature — a lead-ownership record anybody could type a name into would not be
 * a record of anything.
 */

type OpenHouse = {
  code: string;
  created_at: string;
  created_by: string;
  mls_id: string;
  address: string;
  city: string;
  held_on: string;
  status: string;
  desk?: string;
};

type Visit = {
  visit_id: string;
  signed_in_at: string;
  visitor_name: string;
  email: string;
  phone: string;
  has_agent: string;
  their_agent: string;
  timeframe: string;
  consent: string;
  queued: string;
};

async function lookup(url: string): Promise<TypeaheadOption[]> {
  const response = await fetch(url);
  const body = (await response.json()) as { options?: TypeaheadOption[] };
  return body.options ?? [];
}

function shortTime(iso: string): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  return new Date(at).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function OpenHouseDesk() {
  const me = useMe();
  const [listing, setListing] = useState<TypeaheadOption | null>(null);
  const [heldOn, setHeldOn] = useState("");

  const [mine, setMine] = useState<OpenHouse[]>([]);
  const [active, setActive] = useState<OpenHouse | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  const signedIn = me.status === "in";

  /* No agent parameter any more — the server answers for whoever the session
     says you are. Each row carries the token that unlocks its guest list, so
     answering for a name off a query string would have handed anybody every
     visitor's phone number. */
  useEffect(() => {
    if (!signedIn) {
      setMine([]);
      return;
    }
    let live = true;
    void (async () => {
      try {
        const response = await fetch("/api/open-houses");
        const body = (await response.json()) as { open_houses?: OpenHouse[] };
        if (live) setMine(body.open_houses ?? []);
      } catch {
        /* The list is a convenience. Failing to load it is not worth an alarm. */
      }
    })();
    return () => {
      live = false;
    };
  }, [signedIn]);

  const refresh = useCallback(async (house: OpenHouse) => {
    if (!house.desk) return;
    try {
      const response = await fetch(
        `/api/open-houses/${encodeURIComponent(house.code)}/desk?desk=${encodeURIComponent(house.desk)}`,
      );
      const body = (await response.json()) as { visits?: Visit[] };
      setVisits(body.visits ?? []);
    } catch {
      /* Keep whatever we last showed rather than blanking the list. */
    }
  }, []);

  /* Polled rather than pushed. An open house lasts two hours and this is a page
     sitting open on a tablet; a socket would be a lot of machinery to save
     ninety seconds of latency. */
  useEffect(() => {
    if (!active) return;
    void refresh(active);
    const timer = setInterval(() => void refresh(active), 30_000);
    return () => clearInterval(timer);
  }, [active, refresh]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!listing) return setError("Which house are you holding open?");

    setCreating(true);
    try {
      const response = await fetch("/api/open-houses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mlsId: listing.id,
          heldOn,
          notes: "",
        }),
      });
      const body = (await response.json()) as {
        open_house?: OpenHouse;
        desk?: string;
        error?: string;
        code?: string;
      };
      if (!response.ok || !body.open_house) {
        if (body.code === "signed_out") {
          window.location.assign(
            `/signin?next=${encodeURIComponent(window.location.pathname)}`,
          );
          return;
        }
        setError(body.error || "Could not open that sign-in.");
        return;
      }
      const house = { ...body.open_house, desk: body.desk };
      setMine((current) => [house, ...current]);
      setActive(house);
      setVisits([]);
    } catch {
      setError("Could not reach the portal. Check your signal and try again.");
    } finally {
      setCreating(false);
    }
  }

  if (me.status === "loading") {
    return (
      <div className="border border-lcr-line bg-lcr-white p-6 text-sm text-lcr-muted">
        One moment…
      </div>
    );
  }
  if (me.status === "out") return <SignInWall what="An open house" />;

  if (active) {
    const signInUrl = `${origin}/oh/${active.code}`;
    const opted = visits.filter((visit) => visit.consent).length;

    return (
      <div className="space-y-6">
        <div className="border border-lcr-line bg-lcr-white p-6">
          <button
            type="button"
            onClick={() => setActive(null)}
            className="text-xs font-semibold tracking-[0.14em] text-lcr-muted uppercase"
          >
            ← All open houses
          </button>

          <p className="mt-4 font-[family-name:var(--font-display)] text-xl font-bold text-lcr-black">
            {active.address}
          </p>
          <p className="text-sm text-lcr-muted">{active.city}</p>

          <p className="mt-6 text-sm font-semibold tracking-wide text-lcr-black">
            Send people here
          </p>
          <p className="mt-2 font-[family-name:var(--font-display)] text-3xl tracking-[0.12em] text-lcr-red">
            {active.code}
          </p>
          <p className="mt-1 text-sm break-all text-lcr-ink">{signInUrl}</p>
          <p className="mt-2 text-xs text-lcr-muted">
            Write the code on the sign-in card, or hand somebody the tablet with
            this page open. It stops accepting sign-ins after three days.
          </p>

          {active.desk ? (
            <a
              href={`/api/open-houses/${encodeURIComponent(active.code)}/desk?desk=${encodeURIComponent(active.desk)}&format=csv`}
              className="mt-5 inline-block border border-lcr-line px-5 py-3 text-xs font-semibold tracking-[0.14em] text-lcr-black uppercase hover:bg-lcr-red-tint"
            >
              Download for Lofty ({visits.length})
            </a>
          ) : null}
        </div>

        <div className="border border-lcr-line bg-lcr-white p-6">
          <div className="flex items-baseline justify-between gap-4">
            <p className="font-semibold text-lcr-black">
              {visits.length === 0
                ? "Nobody yet"
                : `${visits.length} signed in`}
            </p>
            {visits.length > 0 ? (
              <p className="text-xs text-lcr-muted">{opted} opted in</p>
            ) : null}
          </div>

          {visits.length === 0 ? (
            <p className="mt-3 text-sm text-lcr-muted">
              This updates itself every half a minute. Leave it open.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-lcr-line">
              {visits.map((visit) => (
                <li key={visit.visit_id} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-lcr-black">
                      {visit.visitor_name}
                    </p>
                    <p className="flex-none text-xs text-lcr-muted">
                      {shortTime(visit.signed_in_at)}
                    </p>
                  </div>
                  <p className="text-sm break-all text-lcr-ink">{visit.email}</p>
                  {visit.phone ? (
                    <p className="text-sm text-lcr-ink">{visit.phone}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-lcr-muted">
                    {visit.has_agent === "yes"
                      ? `Working with ${visit.their_agent || "another agent"}`
                      : visit.timeframe || "No timeframe given"}
                    {visit.queued ? ` · ${visit.queued}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <form
        onSubmit={create}
        className="space-y-6 border border-lcr-line bg-lcr-white p-6"
      >
        <SignedInAs me={me.me} />

        <Typeahead
          label="Which house?"
          placeholder="Address or MLS number"
          help="One of ours, and currently listed."
          emptyMessage="Nothing matches in our active listings."
          required
          search={(query) =>
            lookup(`/api/open-house-listings?q=${encodeURIComponent(query)}`)
          }
          onSelect={setListing}
        />

        <label className="block">
          <span className="block text-sm font-semibold tracking-wide text-lcr-black">
            When
          </span>
          <span className="mt-1 block text-xs text-lcr-muted">
            Optional. Just for your own reference — &ldquo;Sat 2–4&rdquo;.
          </span>
          <input
            type="text"
            value={heldOn}
            placeholder="Saturday 2–4"
            onChange={(event) => setHeldOn(event.target.value)}
            className="mt-2 w-full border border-lcr-line bg-lcr-white px-3 py-3 text-base text-lcr-ink placeholder:text-lcr-muted/70"
          />
        </label>

        {error && (
          <p className="border-l-2 border-lcr-red bg-lcr-red-tint px-4 py-3 text-sm text-lcr-black">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={creating}
          className="w-full bg-lcr-red px-6 py-4 text-sm font-semibold tracking-[0.16em] text-lcr-white uppercase disabled:opacity-60"
        >
          {creating ? "Opening…" : "Get a sign-in code"}
        </button>
      </form>

      {mine.length > 0 ? (
        <div>
          <p className="text-sm font-semibold tracking-wide text-lcr-black">
            Yours, recently
          </p>
          <ul className="mt-3 divide-y divide-lcr-line border border-lcr-line bg-lcr-white">
            {mine.map((house) => (
              <li key={house.code}>
                <button
                  type="button"
                  onClick={() => {
                    setActive(house);
                    setVisits([]);
                  }}
                  className="flex w-full items-baseline justify-between gap-3 px-5 py-4 text-left hover:bg-lcr-red-tint/40"
                >
                  <span>
                    <span className="block font-semibold text-lcr-black">
                      {house.address}
                    </span>
                    <span className="block text-xs text-lcr-muted">
                      {[house.city, house.held_on].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex-none font-[family-name:var(--font-display)] tracking-[0.12em] text-lcr-red">
                    {house.code}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
