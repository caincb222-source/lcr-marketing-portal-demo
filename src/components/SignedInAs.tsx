"use client";

import { useEffect, useState } from "react";

/**
 * Who the portal thinks you are, on top of every form that submits something.
 *
 * It replaces the "Your name" picker that used to open each of these forms.
 * That picker was never a check — it was a claim, and anybody could make any
 * claim they liked. Now the name is the one on the session, the form cannot
 * change it, and the server would ignore it if it tried.
 */

export type Me = { agent_name: string; role: "agent" | "admin" | "staff" };

type State =
  | { status: "loading" }
  | { status: "out" }
  | { status: "in"; me: Me };

export function useMe(): State {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const response = await fetch("/api/auth/me");
        const body = (await response.json()) as {
          signed_in?: boolean;
          agent_name?: string;
          role?: Me["role"];
        };
        if (!live) return;
        setState(
          body.signed_in
            ? {
                status: "in",
                me: {
                  agent_name: body.agent_name ?? "",
                  role: body.role ?? "agent",
                },
              }
            : { status: "out" },
        );
      } catch {
        if (live) setState({ status: "out" });
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  return state;
}

export function SignInWall({ what }: { what: string }) {
  const next =
    typeof window === "undefined"
      ? "/"
      : window.location.pathname + window.location.search;

  return (
    <div className="border border-lcr-line bg-lcr-white p-6">
      <p className="font-[family-name:var(--font-display)] text-xl font-bold text-lcr-black">
        Sign in first
      </p>
      <p className="mt-2 max-w-prose text-sm text-lcr-ink">
        {what} carries your name, so the portal needs to know it is you. It takes
        about twenty seconds: pick your name, we email you a six-digit code, and
        then it remembers you for about three months.
      </p>
      <a
        href={`/signin?next=${encodeURIComponent(next)}`}
        className="mt-5 inline-block bg-lcr-red px-6 py-4 text-sm font-semibold tracking-[0.16em] text-lcr-white uppercase"
      >
        Sign in
      </a>
    </div>
  );
}

export default function SignedInAs({ me }: { me: Me }) {
  return (
    <p className="border border-lcr-line bg-lcr-red-tint/40 px-4 py-3 text-sm text-lcr-ink">
      Signed in as{" "}
      <span className="font-semibold text-lcr-black">{me.agent_name}</span>.
      <span className="text-lcr-muted"> Not you? </span>
      <a className="underline" href="/signin">
        Switch
      </a>
      .
    </p>
  );
}
