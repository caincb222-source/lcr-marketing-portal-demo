"use client";

import { useEffect, useRef, useState } from "react";
import Typeahead, { type TypeaheadOption } from "@/components/Typeahead";

/**
 * Two steps, and the second one is the whole point.
 *
 * Picking a name off a list proves nothing — it is exactly what an agent does
 * today to put somebody else's face on a flyer. What proves something is that
 * the code goes to the address on the roster, so the only person who can finish
 * this is the person who can open that inbox.
 */

type Sent = { sent_to: string; expires_in_minutes: number; note?: string };

async function lookup(url: string): Promise<TypeaheadOption[]> {
  const response = await fetch(url);
  const body = (await response.json()) as { options?: TypeaheadOption[] };
  return body.options ?? [];
}

export default function SignInForm({ next }: { next: string }) {
  const [agent, setAgent] = useState<TypeaheadOption | null>(null);
  /* For the handful of people who run this and are not on the roster at all. */
  const [typed, setTyped] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ agent_name: string } | null>(null);

  const codeBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (sent) codeBox.current?.focus();
  }, [sent]);

  async function requestCode(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!agent && !typed.trim()) {
      return setError("Start with your name, or the email address we have for you.");
    }

    setBusy(true);
    try {
      const response = await fetch("/api/auth/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ who: typed.trim() || agent?.primary || "" }),
      });
      const body = (await response.json()) as Sent & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not send a code.");
        return;
      }
      setSent(body);
    } catch {
      setError("Could not reach the portal. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (code.replace(/\D/g, "").length !== 6) {
      return setError("The code is six digits.");
    }

    setBusy(true);
    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = (await response.json()) as {
        agent_name?: string;
        error?: string;
      };
      if (!response.ok) {
        setError(body.error || "That code is not right.");
        if (response.status === 410) setSent(null);
        return;
      }
      setDone({ agent_name: body.agent_name ?? agent?.primary ?? typed.trim() });
      /* A full load rather than a router push, so the header and every server
         component re-render already knowing who this is. */
      window.location.assign(next || "/");
    } catch {
      setError("Could not reach the portal. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="border border-lcr-line bg-lcr-white p-6">
        <p className="font-[family-name:var(--font-display)] text-xl font-bold text-lcr-black">
          Signed in as {done.agent_name}.
        </p>
        <p className="mt-2 text-sm text-lcr-muted">Taking you back…</p>
      </div>
    );
  }

  if (!sent) {
    return (
      <form
        onSubmit={requestCode}
        className="space-y-6 border border-lcr-line bg-lcr-white p-6"
      >
        <Typeahead
          label="Your name"
          placeholder="Start typing your name"
          help="We will send a six-digit code to the email address on your roster row — not to an address typed here."
          emptyMessage="No match on the roster. Try your last name, or check the spelling."
          required
          search={(query) => lookup(`/api/agents?q=${encodeURIComponent(query)}`)}
          onSelect={setAgent}
        />

        <label className="block">
          <span className="block text-sm font-semibold tracking-wide text-lcr-black">
            Not on the list?
          </span>
          <span className="mt-1 block text-xs text-lcr-muted">
            Only for the people who run the studio rather than sell — enter the
            address the brokerage has for you.
          </span>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={typed}
            placeholder="name@example.com"
            onChange={(event) => setTyped(event.target.value)}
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
          disabled={busy}
          className="w-full bg-lcr-red px-6 py-4 text-sm font-semibold tracking-[0.16em] text-lcr-white uppercase disabled:opacity-60"
        >
          {busy ? "Sending…" : "Email me a code"}
        </button>
      </form>
    );
  }

  return (
    <form
      onSubmit={verify}
      className="space-y-6 border border-lcr-line bg-lcr-white p-6"
    >
      <div>
        <p className="text-sm text-lcr-ink">
          Code sent to{" "}
          <span className="font-semibold text-lcr-black">{sent.sent_to}</span>.
        </p>
        <p className="mt-1 text-xs text-lcr-muted">
          It works for {sent.expires_in_minutes} minutes, and only on this
          screen — so finish here rather than on another device.
        </p>
        {sent.note && (
          <p className="mt-2 text-xs text-lcr-muted">{sent.note}</p>
        )}
      </div>

      <label className="block">
        <span className="block text-sm font-semibold tracking-wide text-lcr-black">
          Six-digit code
        </span>
        <input
          ref={codeBox}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          placeholder="000000"
          onChange={(event) => setCode(event.target.value)}
          className="mt-2 w-full border border-lcr-line bg-lcr-white px-3 py-4 text-center font-[family-name:var(--font-display)] text-3xl tracking-[0.4em] text-lcr-black placeholder:text-lcr-muted/40"
        />
      </label>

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
        {busy ? "Checking…" : "Sign in"}
      </button>

      <button
        type="button"
        onClick={() => {
          setSent(null);
          setCode("");
          setError("");
          setTyped("");
        }}
        className="w-full text-center text-xs text-lcr-muted underline"
      >
        Wrong name, or no email arrived? Start again.
      </button>
    </form>
  );
}
