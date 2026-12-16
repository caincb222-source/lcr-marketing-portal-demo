import Link from "next/link";
import { isValidRequestId, normalizeRequestId } from "@/lib/id";
import { TEMPLATE_VARIANTS, type ServiceId } from "@/lib/templates/registry";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ service_id: string }>;
  searchParams: Promise<{ id?: string; variant?: string }>;
};

export const metadata = { title: "Request received" };

export default async function ConfirmationPage({
  params,
  searchParams,
}: Props) {
  const { service_id } = await params;
  const { id, variant } = await searchParams;
  const requestId = id ? normalizeRequestId(id) : "";
  const hasId = Boolean(requestId) && isValidRequestId(requestId);

  // Read from the query param rather than the sheet: the row was written a
  // moment ago and this page has no other reason to make an API call.
  const design = (TEMPLATE_VARIANTS[service_id as ServiceId] ?? []).find(
    (entry) => entry.id === variant,
  );

  return (
    <div className="border border-lcr-line bg-lcr-white p-6 sm:p-8">
      <p className="text-xs font-semibold tracking-[0.2em] text-lcr-red uppercase">
        Got it
      </p>
      <h1 className="lcr-rule mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black sm:text-3xl">
        We&apos;re on it
      </h1>

      <p className="mt-5 text-lcr-ink">
        Your piece is in the queue. It gets built automatically and then has a
        quick once-over from the marketing desk, so most orders land the same
        business day — ready to print or post.
      </p>

      {hasId && (
        <div className="mt-6 border border-lcr-line bg-lcr-paper p-4">
          <p className="text-xs font-semibold tracking-[0.16em] text-lcr-muted uppercase">
            Your reference number
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-wide text-lcr-black">
            {requestId}
          </p>
          <p className="mt-2 text-sm text-lcr-muted">
            Hang onto this — it&apos;s the fastest way for the marketing desk to
            find your order.
          </p>
        </div>
      )}

      {design && (
        <p className="mt-4 text-sm text-lcr-ink">
          <span className="font-semibold">Design:</span> {design.name} —{" "}
          {design.description}
        </p>
      )}

      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        {hasId && (
          <Link
            href={`/status/${requestId}`}
            className="bg-lcr-red px-5 py-3 text-center text-sm font-semibold tracking-[0.12em] text-lcr-white uppercase hover:bg-lcr-red-dark"
          >
            Check the status
          </Link>
        )}
        <Link
          href="/"
          className="border border-lcr-line px-5 py-3 text-center text-sm font-semibold tracking-[0.12em] text-lcr-black uppercase hover:border-lcr-red hover:text-lcr-red"
        >
          Order something else
        </Link>
      </div>
    </div>
  );
}
