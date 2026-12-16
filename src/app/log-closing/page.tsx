import type { Metadata } from "next";
import LogClosingForm from "@/components/LogClosingForm";
import { isSheetConfigured } from "@/lib/sheets";
import NotConnected from "@/components/NotConnected";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Log a closing · LCR Marketing Studio",
};

/**
 * The only page in the portal that takes something in rather than handing
 * something out.
 *
 * It exists because the archive has never known who the client was — the MLS
 * feed does not carry people — and everything we might one day send a past
 * client depends on somebody writing that down once.
 */
export default function LogClosingPage() {
  if (!isSheetConfigured()) return <NotConnected />;

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-6">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-lcr-black sm:text-4xl">
        Log a Closing
      </h1>
      <div className="mt-3 h-[3px] w-12 bg-lcr-red" />

      <p className="mt-6 max-w-prose text-lcr-ink">
        One minute, once, after a closing. It is the only place the people behind
        a sale ever get written down — the MLS feed gives us the house and the
        price, and nothing about who we did it for.
      </p>
      <p className="mt-3 max-w-prose text-sm text-lcr-muted">
        Leave the closing field blank to see what nobody has recorded yet.
        Nothing you enter here sends anything to anybody today.
      </p>

      <div className="mt-8">
        <LogClosingForm />
      </div>
    </main>
  );
}
