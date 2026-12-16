import { BRAND } from "@/lib/brand";
import PortalNote from "@/components/PortalNote";

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-lcr-line bg-lcr-white">
      <div className="mx-auto w-full max-w-6xl px-5 py-6 text-center sm:px-6">
        <p className="font-[family-name:var(--font-display)] text-sm tracking-[0.12em] text-lcr-red uppercase">
          {BRAND.taglineFull}
        </p>
        <p className="mt-2 text-sm text-lcr-muted">
          {BRAND.company} &middot; Offices in {BRAND.offices.join(" & ")}, TX
          &middot; {BRAND.website}
        </p>
        {/* Hidden on the two paths the public reaches. Everything below this
            line stays server-rendered, because the TREC notices have to be on
            the page whatever happens to JavaScript. */}
        <PortalNote />
        <p className="mt-3">
          {/* 22 TAC 531.18(b)(2) / 531.20(b)(1): the label text is prescribed
              by the rule - do not shorten or restyle it. The size floor is 10pt;
              we print 12pt, which is what TREC has proposed raising it to and
              which satisfies both the long and short label forms. These are
              repeated on the homepage itself, because a footer is not reliably
              a "readily noticeable place" and the same proposal would bar it. */}
          {BRAND.iabsUrl ? (
            <>
              <a
                className="text-[12pt] underline underline-offset-2"
                href={BRAND.iabsUrl}
                target="_blank"
                rel="noreferrer"
              >
                Texas Real Estate Commission Information About Brokerage
                Services
              </a>
              <span className="mx-2">&middot;</span>
            </>
          ) : null}
          <a
            className="text-[12pt] underline underline-offset-2"
            href="https://www.trec.texas.gov/sites/default/files/pdf-forms/CN%201-5_0.pdf"
            target="_blank"
            rel="noreferrer"
          >
            Texas Real Estate Commission Consumer Protection Notice
          </a>
        </p>
      </div>
    </footer>
  );
}
