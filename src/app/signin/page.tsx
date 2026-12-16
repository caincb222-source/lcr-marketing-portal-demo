import type { Metadata } from "next";
import SignInForm from "@/components/SignInForm";
import NotConnected from "@/components/NotConnected";
import { isSheetConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in · LCR Marketing Studio",
};

type Params = { searchParams: Promise<{ next?: string }> };

/**
 * Only a path on this site, never an absolute URL.
 *
 * `next` comes off the query string, so without this a link could be crafted
 * that signs an agent in and then sends them somewhere else entirely — which is
 * the classic way a sign-in page becomes a redirector for somebody else's
 * phishing.
 */
function safeNext(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (!value.startsWith("/")) return "/";
  if (value.startsWith("//")) return "/";
  return value;
}

export default async function SignInPage({ searchParams }: Params) {
  if (!isSheetConfigured()) return <NotConnected />;
  const { next } = await searchParams;

  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-lcr-black sm:text-4xl">
        Sign in
      </h1>
      <div className="mt-3 h-[3px] w-12 bg-lcr-red" />

      <p className="mt-6 max-w-prose text-lcr-ink">
        Once, and then the portal knows you. Pick your name and we will email a
        six-digit code to the address on your roster row.
      </p>
      <p className="mt-3 max-w-prose text-sm text-lcr-muted">
        No password to remember or lose. Signing in stays good for about three
        months and renews itself while you are using the portal, so most people
        will do this today and not again until the autumn.
      </p>

      <div className="mt-8">
        <SignInForm next={safeNext(next)} />
      </div>
    </div>
  );
}
