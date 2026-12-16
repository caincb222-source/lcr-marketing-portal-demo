"use client";

import { useState } from "react";
import Typeahead, { type TypeaheadOption } from "@/components/Typeahead";
import SignedInAs, { SignInWall, useMe } from "@/components/SignedInAs";

/**
 * The one thing in this system a person has to type.
 *
 * Nothing in the MLS feed carries who the client was, so this form is the only
 * way that record ever exists. It is built to be finished in under a minute on
 * a phone in a car park, because that is when an agent will actually do it.
 *
 * The consent line is not decoration. It is the only basis on which any of this
 * later becomes an email, so it is a required tick rather than fine print, and
 * the wording says what will actually happen rather than gesturing at it.
 *
 * There is no "your name" field any more. Who recorded a client is the answer
 * to "whose client was that?" years from now, and it comes off the session,
 * where the agent cannot change it and the server would not believe them if
 * they did.
 */

type Side = "seller" | "buyer" | "both";

const SIDES: { value: Side; label: string }[] = [
  { value: "seller", label: "The seller" },
  { value: "buyer", label: "The buyer" },
  { value: "both", label: "Both sides" },
];

type Saved = {
  client_id: string;
  address: string;
  city: string;
  closed_on: string;
};

async function lookup(url: string): Promise<TypeaheadOption[]> {
  const response = await fetch(url);
  const body = (await response.json()) as { options?: TypeaheadOption[] };
  return body.options ?? [];
}

export default function LogClosingForm() {
  const me = useMe();
  const [closing, setClosing] = useState<TypeaheadOption | null>(null);
  const [clientName, setClientName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [side, setSide] = useState<Side | "">("");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);

  function startAnother() {
    setClosing(null);
    setClientName("");
    setEmail("");
    setPhone("");
    setSide("");
    setNotes("");
    setConsent(false);
    setSaved(null);
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");

    if (!closing) return setError("Pick the closing this client was on.");
    if (!clientName.trim()) return setError("The client needs a name.");
    if (!email.trim()) return setError("We need an email address to reach them.");
    if (!side) return setError("Say which side we were on.");
    if (!consent) {
      return setError(
        "We can only keep a client's details once they know we will stay in touch.",
      );
    }

    setSaving(true);
    try {
      const response = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mlsId: closing.id,
          clientName,
          email,
          phone,
          side,
          notes,
          consent,
        }),
      });
      const body = (await response.json()) as Saved & {
        error?: string;
        code?: string;
      };
      if (!response.ok) {
        if (body.code === "signed_out") {
          window.location.assign(
            `/signin?next=${encodeURIComponent(window.location.pathname)}`,
          );
          return;
        }
        setError(body.error || "Could not save that.");
        return;
      }
      setSaved(body);
    } catch {
      setError("Could not reach the portal. Check your signal and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (me.status === "loading") {
    return (
      <div className="border border-lcr-line bg-lcr-white p-6 text-sm text-lcr-muted">
        One moment…
      </div>
    );
  }
  if (me.status === "out") return <SignInWall what="A client record" />;

  if (saved) {
    return (
      <div className="border border-lcr-line bg-lcr-white p-6">
        <p className="font-[family-name:var(--font-display)] text-xl font-bold text-lcr-black">
          Recorded — thank you.
        </p>
        <p className="mt-2 text-sm text-lcr-ink">
          {clientName.trim()} is on the books for{" "}
          {[saved.address, saved.city].filter(Boolean).join(", ")}.
        </p>
        <p className="mt-3 text-xs text-lcr-muted">
          Nothing is sent to them today. When the follow-up tools are switched on
          they will get the anniversary note and a review request, and never more
          than that.
        </p>
        <button
          type="button"
          onClick={startAnother}
          className="mt-5 border border-lcr-line px-5 py-3 text-xs font-semibold tracking-[0.14em] text-lcr-black uppercase hover:bg-lcr-red-tint"
        >
          Log another closing
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-6 border border-lcr-line bg-lcr-white p-6">
      <SignedInAs me={me.me} />

      <Typeahead
        label="Which closing?"
        placeholder="Address, town or MLS number"
        help="Leave it blank to see the closings nobody has recorded a client against yet."
        emptyMessage="Nothing matches. Only closings from the last few months are listed."
        required
        search={(query) =>
          lookup(`/api/closings?q=${encodeURIComponent(query)}`)
        }
        onSelect={setClosing}
      />

      <Field
        label="Client name"
        help="However you'd greet them. It goes at the top of anything we send."
        placeholder="The Hendersons"
        value={clientName}
        onChange={setClientName}
        required
      />

      <Field
        label="Email"
        type="email"
        help="The address they actually read."
        placeholder="name@example.com"
        value={email}
        onChange={setEmail}
        required
      />

      <Field
        label="Phone"
        type="tel"
        help="Optional. We don't text from here — it's so you can find them later."
        placeholder="(903) 555-0134"
        value={phone}
        onChange={setPhone}
      />

      <fieldset>
        <legend className="block text-sm font-semibold tracking-wide text-lcr-black">
          We represented <span className="ml-1 text-lcr-red">*</span>
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {SIDES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setSide(option.value)}
              aria-pressed={side === option.value}
              className={`border px-4 py-3 text-sm font-semibold ${
                side === option.value
                  ? "border-lcr-red bg-lcr-red-tint text-lcr-black"
                  : "border-lcr-line bg-lcr-white text-lcr-ink"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      <Field
        label="Anything worth remembering"
        help="Optional. A detail that would make a note to them next year sound like it came from a person."
        placeholder="Moved up from Houston, two kids, wanted the shop out back."
        value={notes}
        onChange={setNotes}
      />

      <label className="flex gap-3 border border-lcr-line bg-lcr-red-tint/40 p-4">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-1 h-4 w-4 flex-none accent-lcr-red"
        />
        <span className="text-sm text-lcr-ink">
          <span className="font-semibold text-lcr-black">
            They know Leslie Cain Realty will stay in touch.
          </span>{" "}
          We only keep a client&apos;s details on that basis. Every email we send
          them carries an unsubscribe link, and one click stops all of it, from
          every agent.
        </span>
      </label>

      {error && (
        <p className="border-l-2 border-lcr-red bg-lcr-red-tint px-4 py-3 text-sm text-lcr-black">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="w-full bg-lcr-red px-6 py-4 text-sm font-semibold tracking-[0.16em] text-lcr-white uppercase disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save the client"}
      </button>

      <p className="text-center text-xs text-lcr-muted">
        Nothing is sent to them today.
      </p>
    </form>
  );
}

type FieldProps = {
  label: string;
  help?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
};

function Field({
  label,
  help,
  placeholder,
  value,
  onChange,
  required,
  type = "text",
}: FieldProps) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold tracking-wide text-lcr-black">
        {label}
        {required && <span className="ml-1 text-lcr-red">*</span>}
      </span>
      {help && <span className="mt-1 block text-xs text-lcr-muted">{help}</span>}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full border border-lcr-line bg-lcr-white px-3 py-3 text-base text-lcr-ink placeholder:text-lcr-muted/70"
      />
    </label>
  );
}
