"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";
import { isPublicPath } from "@/lib/public-paths";
import {
  DATA_TOOL_SERVICE_IDS,
  LISTING_TOOL_SERVICE_IDS,
} from "@/lib/tabs";

/**
 * The portal has three galleries and they do different jobs. Flyer Fill Outs
 * fills a template from a listing. Data Tools answers a question out of our
 * own closings. Listing Tools is for the conversation before there is a
 * listing at all. Before this nav existed there was one page and no way to
 * reach anything else, so the split has to be visible at the top rather than
 * implied by a URL.
 *
 * A client component only because the active tab needs `usePathname`. Nothing
 * else here is dynamic - BRAND is a static import.
 */
const TABS = [
  {
    href: "/",
    label: "Flyer Fill Outs",
    /** The gallery itself; /request and /templates hang off it. */
    match: (path: string) =>
      !isDataToolPath(path) &&
      !isListingToolPath(path) &&
      (path === "/" ||
        path.startsWith("/request") ||
        path.startsWith("/templates")),
  },
  {
    href: "/data-tools",
    label: "Data Tools",
    match: isDataToolPath,
  },
  {
    href: "/listing-tools",
    label: "Listing Tools",
    match: isListingToolPath,
  },
  /* The odd one out, and deliberately last. The three before it hand something
     out; this one takes something in. It earns a place in the nav anyway,
     because a form nobody can find is a form nobody fills in. */
  {
    href: "/log-closing",
    label: "Log a Closing",
    match: (path: string) => path.startsWith("/log-closing"),
  },
  {
    href: "/open-house",
    label: "Open House",
    match: (path: string) => path.startsWith("/open-house"),
  },
];

/* Appended only for the people who have one. The page itself answers "not
   found" to everybody else, so this saves them a link that would lie rather
   than doing any of the actual protecting. */
const DESK_TAB = {
  href: "/admin",
  label: "Desk",
  match: (path: string) => path.startsWith("/admin"),
};

/**
 * Request pages live under /request/<service_id> whichever gallery they
 * belong to, and this component is client-side: it cannot look the service up
 * to ask which. The id lists in src/lib/tabs.ts are the honest version of a
 * lookup we cannot do here.
 */
function isDataToolPath(path: string): boolean {
  return (
    path.startsWith("/data-tools") ||
    DATA_TOOL_SERVICE_IDS.some((id) => path.startsWith("/request/" + id))
  );
}

function isListingToolPath(path: string): boolean {
  return (
    path.startsWith("/listing-tools") ||
    /* Its own page rather than a service, but it belongs to this gallery and
       the tab should say so. */
    path.startsWith("/listing-presentation") ||
    LISTING_TOOL_SERVICE_IDS.some((id) => path.startsWith("/request/" + id))
  );
}

/**
 * Who you are, top right.
 *
 * Fetched rather than passed down, because the layout that renders this is not
 * re-rendered when somebody signs in on another tab, and a header claiming the
 * wrong name is worse than one that takes a moment to fill in.
 */
type Who = { name: string | null; admin: boolean; known: boolean };

function useWho(): Who {
  const [who, setWho] = useState<Who>({ name: null, admin: false, known: false });

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const body = (await (await fetch("/api/auth/me")).json()) as {
          signed_in?: boolean;
          agent_name?: string;
          role?: string;
        };
        if (!live) return;
        setWho({
          name: body.signed_in ? (body.agent_name ?? "") : null,
          admin: body.role === "admin" || body.role === "staff",
          known: true,
        });
      } catch {
        if (live) setWho({ name: null, admin: false, known: true });
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  return who;
}

function WhoAmI({ name, known }: { name: string | null; known: boolean }) {

  // Nothing at all until we know, rather than flashing "Sign in" at somebody
  // who already is.
  if (!known) return null;

  if (!name) {
    return (
      <a
        href="/signin"
        className="text-xs tracking-[0.14em] text-lcr-white/70 uppercase hover:text-lcr-white"
      >
        Sign in
      </a>
    );
  }

  async function signOut() {
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      window.location.assign("/");
    }
  }

  return (
    <span className="text-xs tracking-[0.14em] text-lcr-white/70 uppercase">
      {name}
      <button
        type="button"
        onClick={signOut}
        className="ml-3 underline hover:text-lcr-white"
      >
        Sign out
      </button>
    </span>
  );
}

export default function Header() {
  const pathname = usePathname() ?? "/";
  const who = useWho();

  /* A stranger who scanned a yard sign or an open house card gets the name and
     nothing else. Offering them a nav bar with "Log a Closing" on it invites
     them into an internal system and makes the brokerage look like it cannot
     tell its staff from its customers. */
  if (isPublicPath(pathname)) {
    return (
      <header className="border-b-2 border-lcr-red bg-lcr-black text-lcr-white">
        <div className="mx-auto w-full max-w-6xl px-5 py-4 sm:px-6">
          {/* Out to the public site, not into the studio. */}
          <a href={`https://${BRAND.website}`} className="block">
            <span className="block font-[family-name:var(--font-display)] text-lg leading-none font-bold tracking-wide uppercase sm:text-xl">
              Leslie Cain Realty
            </span>
            <span className="mt-1 block text-xs tracking-[0.18em] text-lcr-white/70 uppercase">
              {BRAND.tagline}
            </span>
          </a>
        </div>
      </header>
    );
  }

  return (
    <header className="border-b-2 border-lcr-red bg-lcr-black text-lcr-white">
      <div className="mx-auto w-full max-w-6xl px-5 pt-4 sm:px-6">
        <div className="flex items-baseline justify-between gap-4">
          <Link href="/" className="group">
            <span className="block font-[family-name:var(--font-display)] text-lg leading-none font-bold tracking-wide uppercase sm:text-xl">
              Leslie Cain Realty
            </span>
            <span className="mt-1 block text-xs tracking-[0.18em] text-lcr-white/70 uppercase">
              {BRAND.portalName}
            </span>
          </Link>
          <span className="hidden sm:block">
            <WhoAmI name={who.name} known={who.known} />
          </span>
        </div>

        <nav aria-label="Sections" className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {(who.admin ? [...TABS, DESK_TAB] : TABS).map((tab) => {
            const active = tab.match(pathname);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-[2px] border-b-2 pb-3 text-sm font-semibold tracking-[0.12em] uppercase transition ${
                  active
                    ? "border-lcr-red text-lcr-white"
                    : "border-transparent text-lcr-white/60 hover:text-lcr-white"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
