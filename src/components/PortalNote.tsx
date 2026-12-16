"use client";

import { usePathname } from "next/navigation";
import { isPublicPath } from "@/lib/public-paths";

/**
 * "Internal tool for LCR agents" — true, and true only for agents.
 *
 * The footer is shared by the whole app, including the two pages the public
 * actually reaches: a listing page off a yard sign, and an open house sign-in.
 * Telling a stranger standing in somebody's kitchen that they are looking at an
 * internal tool is a small thing that makes the brokerage look like it cannot
 * tell its staff from its customers.
 *
 * Only this sentence is client-side. The brokerage line and the two TREC
 * notices below it stay in the server-rendered footer, because those have to be
 * on the page whatever happens to JavaScript.
 */
export default function PortalNote() {
  const pathname = usePathname() ?? "/";
  if (isPublicPath(pathname)) return null;

  return (
    <p className="mt-3 text-xs text-lcr-muted">
      Internal tool for LCR agents. Questions about a request? Reach out to the
      marketing desk.
    </p>
  );
}
