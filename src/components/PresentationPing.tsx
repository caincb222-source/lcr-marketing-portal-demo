"use client";

import { useEffect } from "react";

/**
 * Tells the portal the seller opened this, once per browser session.
 *
 * Per session rather than per load, so "opened four times" means they came back
 * four times rather than that they refreshed. If sessionStorage is unavailable
 * — a locked-down browser, private mode in some versions — it falls back to
 * pinging anyway, because an inflated count is a far smaller problem than an
 * agent believing a seller never looked.
 */
export default function PresentationPing({ code }: { code: string }) {
  useEffect(() => {
    const key = `lcr-p-${code}`;
    let seen = false;
    try {
      seen = sessionStorage.getItem(key) === "1";
      if (!seen) sessionStorage.setItem(key, "1");
    } catch {
      seen = false;
    }
    if (seen) return;

    void fetch(`/api/presentations/${encodeURIComponent(code)}/view`, {
      method: "POST",
      keepalive: true,
    }).catch(() => {
      /* Nothing to do and nothing to say. The seller is reading the page. */
    });
  }, [code]);

  return null;
}
