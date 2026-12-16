"use client";

import { useCallback, useEffect, useState } from "react";
import SignedInAs, { SignInWall, useMe } from "@/components/SignedInAs";

/**
 * Make a link for one seller, then watch whether they read it.
 *
 * The reading is the point. A pre-listing packet lands in an inbox and is never
 * heard of again; a link tells the agent it was opened twice on Sunday night,
 * which is a genuinely different conversation to walk into on Monday.
 */

type Views = { count: number; firstAt: string | null; lastAt: string | null };

type Presentation = {
  code: string;
  created_at: string;
  seller_name: string;
  address: string;
  town: string;
  band_label: string;
  views: Views;
};

function when(iso: string | null): string {
  if (!iso) return "";
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  return new Date(at).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function PresentationDesk() {
  const me = useMe();

  const [towns, setTowns] = useState<string[]>([]);
  const [bands, setBands] = useState<string[]>([]);
  const [mine, setMine] = useState<Presentation[]>([]);

  const [sellerName, setSellerName] = useState("");
  const [address, setAddress] = useState("");
  const [town, setTown] = useState("");
  const [bandLabel, setBandLabel] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");
  const [justMade, setJustMade] = useState<string>("");

  useEffect(() => setOrigin(window.location.origin), []);

  const signedIn = me.status === "in";

  const load = useCallback(async () => {
    if (!signedIn) return;
    try {
      const response = await fetch("/api/presentations");
      if (!response.ok) return;
      const body = (await response.json()) as {
        presentations?: Presentation[];
        towns?: string[];
        bands?: string[];
      };
      setMine(body.presentations ?? []);
      setTowns(body.towns ?? []);
      setBands(body.bands ?? []);
    } catch {
      /* The list is a convenience; failing to load it is not worth an alarm. */
    }
  }, [signedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!town) return setError("Which town is the house in?");
    if (!bandLabel) return setError("Roughly what do you expect it to list for?");

    setBusy(true);
    try {
      const response = await fetch("/api/presentations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sellerName, address, town, bandLabel }),
      });
      const body = (await response.json()) as {
        presentation?: { code: string };
        error?: string;
        code?: string;
      };
      if (!response.ok || !body.presentation) {
        if (body.code === "signed_out") {
          window.location.assign(
            `/signin?next=${encodeURIComponent(window.location.pathname)}`,
          );
          return;
        }
        setError(body.error || "Could not make that link.");
        return;
      }
      setJustMade(body.presentation.code);
      setSellerName("");
      setAddress("");
      await load();
    } catch {
      setError("Could not reach the portal. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (me.status === "loading") {
    return (
      <p className="border border-lcr-line bg-lcr-white px-4 py-3 text-sm text-lcr-muted">
        One moment…
      </p>
    );
  }
  if (me.status === "out") return <SignInWall what="A listing presentation" />;

  return (
    <div className="space-y-8">
      <form
        onSubmit={create}
        className="space-y-6 border border-lcr-line bg-lcr-white p-6"
      >
        <SignedInAs me={me.me} />

        <Field
          label="Seller's name"
          help="However you would greet them. It goes at the top of the page."
          placeholder="The Hendersons"
          value={sellerName}
          onChange={setSellerName}
        />

        <Field
          label="Address"
          help="Optional — the page reads better with it."
          placeholder="412 Dogwood Trail"
          value={address}
          onChange={setAddress}
        />

        <Picker
          label="Town"
          help="Only towns we have actually closed in, because that is where our numbers come from."
          options={towns}
          value={town}
          onChange={setTown}
          required
        />

        <Picker
          label="What do you expect it to list for?"
          help="This picks which slice of our own closings the seller sees."
          options={bands}
          value={bandLabel}
          onChange={setBandLabel}
          required
        />

        {error && (
          <p className="border-l-2 border-lcr-red bg-lcr-red-tint px-4 py-3 text-sm text-lcr-black">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full bg-lcr-red px-6 py-4 text-sm font-semibold tracking-[0.16em] text-lcr-white uppercase disabled:opacity-60"
        >
          {busy ? "Making it…" : "Make the link"}
        </button>
      </form>

      {mine.length > 0 && (
        <div>
          <p className="text-sm font-semibold tracking-wide text-lcr-black">
            Yours, and whether they have looked
          </p>
          <ul className="mt-3 divide-y divide-lcr-line border border-lcr-line bg-lcr-white">
            {mine.map((entry) => (
              <li
                key={entry.code}
                className={`px-5 py-4 ${entry.code === justMade ? "bg-lcr-red-tint/40" : ""}`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-semibold text-lcr-black">
                    {entry.seller_name || entry.address || entry.town}
                  </p>
                  <p className="flex-none font-[family-name:var(--font-display)] tracking-[0.12em] text-lcr-red">
                    {entry.code}
                  </p>
                </div>
                <p className="text-xs text-lcr-muted">
                  {[entry.address, entry.town, entry.band_label]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="mt-1 text-sm break-all text-lcr-ink">
                  {origin}/p/{entry.code}
                </p>
                <p className="mt-1 text-xs">
                  {entry.views.count === 0 ? (
                    <span className="text-lcr-muted">Not opened yet.</span>
                  ) : (
                    <span className="text-lcr-black">
                      Opened {entry.views.count}{" "}
                      {entry.views.count === 1 ? "time" : "times"} · last{" "}
                      {when(entry.views.lastAt)}
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type FieldProps = {
  label: string;
  help?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
};

function Field({ label, help, placeholder, value, onChange }: FieldProps) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold tracking-wide text-lcr-black">
        {label}
      </span>
      {help && <span className="mt-1 block text-xs text-lcr-muted">{help}</span>}
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full border border-lcr-line bg-lcr-white px-3 py-3 text-base text-lcr-ink placeholder:text-lcr-muted/70"
      />
    </label>
  );
}

function Picker({
  label,
  help,
  options,
  value,
  onChange,
  required,
}: {
  label: string;
  help?: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold tracking-wide text-lcr-black">
        {label}
        {required && <span className="ml-1 text-lcr-red">*</span>}
      </span>
      {help && <span className="mt-1 block text-xs text-lcr-muted">{help}</span>}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full border border-lcr-line bg-lcr-white px-3 py-3 text-base text-lcr-ink"
      >
        <option value="">Choose one…</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
