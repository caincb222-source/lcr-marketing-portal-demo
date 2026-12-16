import type { Metadata } from "next";
import PresentationDesk from "@/components/PresentationDesk";
import NotConnected from "@/components/NotConnected";
import { isSheetConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Listing presentation · LCR Marketing Studio",
};

/**
 * The listing presentation.
 *
 * The same argument as the pre-listing packet, from the same data, in a vehicle
 * that can tell you whether it was read — and one that stays true after it is
 * sent, because it is rebuilt every time the seller opens it.
 */
export default function ListingPresentationPage() {
  if (!isSheetConfigured()) return <NotConnected />;

  return (
    <div className="mx-auto w-full">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-lcr-black sm:text-4xl">
        Listing Presentation
      </h1>
      <div className="mt-3 h-[3px] w-12 bg-lcr-red" />

      <p className="mt-6 max-w-prose text-lcr-ink">
        A page you send one seller before the appointment. It shows the marketing
        their listing would get — read live off this portal, not written down
        somewhere — and our own closing numbers for their town and price range.
      </p>
      <p className="mt-3 max-w-prose text-sm text-lcr-muted">
        You will see when they open it, and how often. That is the part worth
        having: walking in knowing they read it twice on Sunday night is a
        different conversation to walking in hoping they read it.
      </p>

      <div className="mt-8">
        <PresentationDesk />
      </div>
    </div>
  );
}
