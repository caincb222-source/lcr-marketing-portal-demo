import type { Metadata } from "next";
import OpenHouseDesk from "@/components/OpenHouseDesk";
import NotConnected from "@/components/NotConnected";
import { isSheetConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open house · LCR Marketing Studio",
};

/**
 * The desk for an open house.
 *
 * The reason this exists is not that clipboards are old-fashioned. It is that
 * a name on a clipboard, or in a form hosted by somebody else's platform, is a
 * lead whose ownership is a matter of memory by the time it matters. A sign-in
 * here is written to Leslie Cain Realty's own sheet, stamped with the agent who
 * was standing in the house, before anything else is done with it.
 */
export default function OpenHousePage() {
  if (!isSheetConfigured()) return <NotConnected />;

  return (
    <div className="mx-auto w-full">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-lcr-black sm:text-4xl">
        Open House
      </h1>
      <div className="mt-3 h-[3px] w-12 bg-lcr-red" />

      <p className="mt-6 max-w-prose text-lcr-ink">
        Pick the house, get a five-character code, and put it on the sign-in card
        by the door. Everyone who signs in is recorded as yours, here, first.
      </p>
      <p className="mt-3 max-w-prose text-sm text-lcr-muted">
        Anyone who says they are already working with an agent is thanked and
        left alone — no emails, no sequence. Everyone else is asked, in plain
        words, whether they want to hear from you, and told exactly what will
        arrive if they say yes.
      </p>

      <div className="mt-8">
        <OpenHouseDesk />
      </div>
    </div>
  );
}
