"use client";

import { useState } from "react";
import { BRAND } from "@/lib/brand";

/**
 * The sign-in sheet, on a phone.
 *
 * Every decision here is about a person standing in somebody else's kitchen
 * with an agent watching: big targets, no scrolling to find the button, and
 * nothing asked that we do not have a reason to ask.
 *
 * The agent question is not a formality. If they are already working with
 * somebody, that person has a client and we have a visitor, and the form stops
 * asking for permission to email them — because we are not going to.
 */

type Props = {
  code: string;
  agentName: string;
  agentPhone: string;
};

const TIMEFRAMES = ["Just looking", "In a few months", "Ready now"];

type Done = {
  agent: { name: string; phone: string };
  address: string;
  follow_up: string;
};

export default function OpenHouseSignIn({
  code,
  agentName,
  agentPhone,
}: Props) {
  const [visitorName, setVisitorName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [hasAgent, setHasAgent] = useState<boolean | null>(null);
  const [theirAgent, setTheirAgent] = useState("");
  const [timeframe, setTimeframe] = useState("");
  const [consent, setConsent] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");

    if (!visitorName.trim()) return setError("We just need a name.");
    if (!email.trim()) return setError("And an email address.");
    if (hasAgent === null) {
      return setError("Let us know whether you are already working with an agent.");
    }

    setSaving(true);
    try {
      const response = await fetch(
        `/api/open-houses/${encodeURIComponent(code)}/sign-in`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            visitorName,
            email,
            phone,
            hasAgent,
            theirAgent,
            timeframe,
            consent: hasAgent ? false : consent,
          }),
        },
      );
      const body = (await response.json()) as Done & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not save that. Please tell the agent.");
        return;
      }
      setDone(body);
    } catch {
      setError("No signal in here. Ask the agent to add you.");
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    const who = done.agent.name || agentName;
    const number = done.agent.phone || agentPhone;

    return (
      <div className="border border-lcr-line bg-lcr-white p-6">
        <p className="font-[family-name:var(--font-display)] text-xl font-bold text-lcr-black">
          You are signed in — thank you.
        </p>
        <p className="mt-3 text-sm text-lcr-ink">
          {who} knows you came by.
          {number ? (
            <>
              {" "}
              If anything comes to mind later,{" "}
              <a className="underline" href={`tel:${number}`}>
                {number}
              </a>{" "}
              reaches them directly.
            </>
          ) : null}
        </p>

        {/* Say exactly what will happen. A vague "we'll be in touch" is how
            people end up feeling followed rather than helped. */}
        <p className="mt-4 text-xs text-lcr-muted">
          {done.follow_up === "queued"
            ? `You will get a note from ${who} today, the details of the house in a couple of days, and one more after that. Three emails, then it stops. Every one of them has an unsubscribe link.`
            : done.follow_up === "working_with_an_agent"
              ? "You told us you are working with an agent, so we will leave the follow-up to them. Nothing is being sent."
              : "We are not adding you to anything. Nothing is being sent."}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-6 border border-lcr-line bg-lcr-white p-6"
    >
      <Field
        label="Your name"
        value={visitorName}
        onChange={setVisitorName}
        placeholder="Jane Whitaker"
        required
        autoComplete="name"
      />

      <Field
        label="Email"
        type="email"
        value={email}
        onChange={setEmail}
        placeholder="name@example.com"
        required
        autoComplete="email"
      />

      <Field
        label="Phone"
        type="tel"
        help="Optional."
        value={phone}
        onChange={setPhone}
        placeholder="(903) 555-0134"
        autoComplete="tel"
      />

      <fieldset>
        <legend className="block text-sm font-semibold tracking-wide text-lcr-black">
          Are you working with a real estate agent?
          <span className="ml-1 text-lcr-red">*</span>
        </legend>
        <div className="mt-2 flex gap-2">
          {[
            { value: true, label: "Yes" },
            { value: false, label: "Not yet" },
          ].map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => setHasAgent(option.value)}
              aria-pressed={hasAgent === option.value}
              className={`flex-1 border px-4 py-4 text-base font-semibold ${
                hasAgent === option.value
                  ? "border-lcr-red bg-lcr-red-tint text-lcr-black"
                  : "border-lcr-line bg-lcr-white text-lcr-ink"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      {hasAgent === true ? (
        <>
          <Field
            label="Who is helping you?"
            help="Optional — it just saves any crossed wires."
            value={theirAgent}
            onChange={setTheirAgent}
            placeholder="Their name or brokerage"
          />
          <p className="border-l-2 border-lcr-line bg-lcr-red-tint/30 px-4 py-3 text-sm text-lcr-ink">
            Then we will leave the follow-up to them. {agentName} is happy to
            answer anything about the house while you are here.
          </p>
        </>
      ) : null}

      {hasAgent === false ? (
        <>
          <fieldset>
            <legend className="block text-sm font-semibold tracking-wide text-lcr-black">
              How soon are you looking?
            </legend>
            <span className="mt-1 block text-xs text-lcr-muted">Optional.</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {TIMEFRAMES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() =>
                    setTimeframe((current) => (current === option ? "" : option))
                  }
                  aria-pressed={timeframe === option}
                  className={`border px-4 py-3 text-sm font-semibold ${
                    timeframe === option
                      ? "border-lcr-red bg-lcr-red-tint text-lcr-black"
                      : "border-lcr-line bg-lcr-white text-lcr-ink"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </fieldset>

          {/* Never pre-ticked, and it says what arrives rather than gesturing
              at "updates". Three emails is a promise the code keeps. */}
          <label className="flex gap-3 border border-lcr-line bg-lcr-red-tint/40 p-4">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-1 h-5 w-5 flex-none accent-lcr-red"
            />
            <span className="text-sm text-lcr-ink">
              <span className="font-semibold text-lcr-black">
                Email me about this house.
              </span>{" "}
              A note from {agentName} today, the details of the house in a couple
              of days, and one more after that asking what you thought. Three
              emails, then it stops. Unsubscribe in one click, any time.
            </span>
          </label>
        </>
      ) : null}

      {error && (
        <p className="border-l-2 border-lcr-red bg-lcr-red-tint px-4 py-3 text-sm text-lcr-black">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="w-full bg-lcr-red px-6 py-5 text-sm font-semibold tracking-[0.16em] text-lcr-white uppercase disabled:opacity-60"
      >
        {saving ? "Signing you in…" : "Sign in"}
      </button>

      <p className="text-center text-xs text-lcr-muted">
        {BRAND.company} keeps this. We do not sell or share it.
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
  autoComplete?: string;
};

function Field({
  label,
  help,
  placeholder,
  value,
  onChange,
  required,
  type = "text",
  autoComplete,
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
        autoComplete={autoComplete}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full border border-lcr-line bg-lcr-white px-3 py-4 text-base text-lcr-ink placeholder:text-lcr-muted/70"
      />
    </label>
  );
}
