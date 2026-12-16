import Link from "next/link";

export default function NotFound() {
  return (
    <div className="border border-lcr-line bg-lcr-white p-6">
      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-xl font-semibold text-lcr-black">
        Nothing here
      </h1>
      <p className="mt-4 text-lcr-ink">
        That page doesn&apos;t exist in the studio. The gallery has everything.
      </p>
      <Link
        href="/"
        className="mt-6 inline-block bg-lcr-red px-5 py-3 text-sm font-semibold tracking-[0.12em] text-lcr-white uppercase hover:bg-lcr-red-dark"
      >
        Back to the gallery
      </Link>
    </div>
  );
}
