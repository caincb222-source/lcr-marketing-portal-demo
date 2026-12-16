import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Barlow_Semi_Condensed } from "next/font/google";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { BRAND } from "@/lib/brand";
import "./globals.css";

/**
 * Cinzel is self-hosted rather than pulled through next/font/google.
 *
 * next/font/google requests static-instance URLs for Cinzel that Google now
 * 404s, and Next's response to a failed font download is to silently swap in a
 * metric-matched fallback — which would ship every LCR headline in the wrong
 * typeface without the build ever going red. These are the OFL-licensed
 * variable woff2 files straight from Google Fonts, so the build needs no
 * network at all for the brand's headline face.
 */
const cinzel = localFont({
  src: [
    { path: "./fonts/cinzel-latin-var.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/cinzel-latin-ext-var.woff2", weight: "400 700", style: "normal" },
  ],
  variable: "--font-cinzel",
  display: "swap",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

const barlow = Barlow_Semi_Condensed({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${BRAND.shortName} ${BRAND.portalName}`,
  description: `Marketing assets on request for ${BRAND.company} agents.`,
  // Internal tool reached by unlisted link — keep it out of search results.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#8A1717",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${cinzel.variable} ${barlow.variable}`}>
      <body>
        {process.env.LCR_DEMO === "1" && (
          <div
            role="note"
            style={{
              background: "#8A1717",
              color: "#fff",
              textAlign: "center",
              padding: "8px 16px",
              fontSize: 14,
            }}
          >
            Portfolio demo: every agent, listing and request here is invented,
            and nothing is emailed or rendered for real.{" "}
            <a
              href="https://github.com/caincb222-source/lcr-marketing-portal-demo"
              style={{ color: "#fff", textDecoration: "underline" }}
            >
              View the code
            </a>
          </div>
        )}
        <Header />
        {/* The shell is sized for the galleries, which are the only pages
            with anything to spread out: ten flyers at max-w-3xl stacked three
            across in a 768px column on a 27-inch monitor, which read as a
            phone layout somebody had stretched.

            Widening the shell is safe because nothing that needs a narrow
            measure relies on it. Running text carries its own max-w-xl or
            max-w-prose, and every single-column page -- the sign-in, the open
            house sign-in at /oh, the seller's presentation at /p, the request
            form -- sets its own width. The shell only decides how far the
            grids may spread. */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-6 sm:py-12">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
