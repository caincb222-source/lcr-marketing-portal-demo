/**
 * Shown when the Google Sheet env vars are missing or the Sheets API refuses
 * the call. Agents should never see this — it means the deployment is not
 * finished — so it says exactly that rather than pretending nothing is wrong.
 */
export default function NotConnected({ detail }: { detail?: string }) {
  return (
    <div className="border border-lcr-line bg-lcr-white p-6">
      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-xl font-semibold text-lcr-black">
        Not connected yet
      </h1>
      <p className="mt-4 text-lcr-ink">
        This portal can&apos;t reach its Google Sheet, so there&apos;s nothing to
        show. That&apos;s a setup issue on our end, not anything you did.
      </p>
      <p className="mt-3 text-sm text-lcr-muted">
        Give the marketing desk a shout and we&apos;ll get it sorted.
      </p>
      {detail && (
        <p className="mt-4 border-t border-lcr-line pt-3 font-mono text-xs break-words text-lcr-muted">
          {detail}
        </p>
      )}
    </div>
  );
}
