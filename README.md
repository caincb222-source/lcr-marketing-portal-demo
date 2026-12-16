# LCR Marketing Studio: portfolio demo

A self-serve marketing portal I built for Leslie Cain Realty, a 38-agent independent real estate brokerage in East Texas. Agents pick a piece of marketing (an open house flyer, a social pack, an area market brief), say which listing it's for, and a finished, brand-compliant file comes back by email after a one-click review.

I built it with Claude Code as the brokerage's only marketing and technical person. It ran in production from August to November 2026.

> **This copy runs on invented sample data.** Every agent, listing and request in it is made up, and in demo mode nothing is emailed, stored or rendered for real. The production repository stays private because it touches real client and agent data.

![Gallery of marketing pieces](docs/screenshots/01-gallery.png)

## Why it existed

Every flyer and social post for 38 agents went through one person: me. Agents texted a listing address, I built the piece in Canva, and they waited. The portal turned that into a request form plus an automated pipeline, so the routine work happened without me and my time went to review.

## How it works

```
Agent (phone)                       Review                      Delivery
     │                                │                             │
     ▼                                │                             │
Request form ──▶ Google Sheet ──▶ Hourly worker ──▶ Render (HTML → PNG/PDF)
(Next.js on Vercel)  (data store)     claims queued rows     with headless Chromium
                                         │
                                         ▼
                              Compliance guards (TREC, Fair Housing,
                              photo rules) ── hold with a reason ──▶ Desk
                                         │
                                         ▼
                              Review email ──▶ Approve (signed one-click link)
                                                         │
                                                         ▼
                                              Finished file emailed to the agent
```

- **Front end:** Next.js 15 (App Router), React 19, TypeScript, Tailwind 4.
- **Data:** a Google Sheet behind a service account. It's a deliberate choice: the broker can read and fix it without me, and a nightly listing-sync agent keeps it current from the CRM.
- **Rendering:** each flyer is an HTML template rendered to PNG or PDF with `playwright-core` and `@sparticuz/chromium` in a serverless function, then stored in Vercel Blob.
- **Mail:** one module (`src/lib/mail/send.ts`) is the only path to the email provider, so suppression lists, a daily cap, unsubscribe footers and an audit log can't be skipped by any caller.
- **Sign-in:** email one-time codes with signed cookies. The server never stores the code, and identity comes from the session, never from the form body.

## Things I'm proud of

- **Compliance is enforced in code, not left to memory.** Flyers that would break Texas Real Estate Commission (TREC) advertising rules (value language like "priced under appraisal", missing broker name) are held automatically. The hold reason is written onto the request row so nobody has to guess why it's stuck (PR #47).
- **Small, revertible changes.** New layouts shipped in three pull requests each: the module alone, then the ability to render it, then the switch that exposes it. Any step can be reverted on its own.
- **A stress-test harness for layouts.** It renders tricky cases (long addresses, missing beds and baths, four stat chips) and checks spacing and overflow numerically. It caught overlaps the eye missed.
- **Fails safe.** When the roster can't be read, the user is treated as signed out rather than "probably fine". Approval links are signed and expire.

## What I learned

The pipeline worked, but agents kept texting me instead of using it. I built what I thought they needed before watching how they actually asked for help. Next time I'd shadow the users first, ship the smallest version inside a tool they already use, and track usage from week one.

## Why it's paused

In late 2026 Coldwell Banker Apex acquired the brokerage's Lindale office, and the broker now runs a smaller team under Coldwell Banker Apex. A request portal built for 38 agents and the old brand no longer fits, so production was paused. A new version for the smaller team would reuse the render pipeline, compliance guards and mail module, and drop multi-agent sign-in.

## Screenshots

| Request form | Design choices |
| --- | --- |
| ![Request form](docs/screenshots/02-request-form.png) | ![Template variants](docs/screenshots/03-template-variants.png) |

| Data tools | Listing tools |
| --- | --- |
| ![Data tools](docs/screenshots/05-data-tools.png) | ![Listing tools](docs/screenshots/04-listing-tools.png) |

## Run the demo yourself

```bash
npm ci
cp .env.example .env.local
# then add these two lines to .env.local:
#   LCR_DEMO=1
#   APPROVAL_SECRET=any-long-random-string
npm run build && npm start
```

Open http://localhost:3000. Demo mode (`LCR_DEMO=1`) swaps the Google Sheet for invented rows in `src/lib/fixtures.ts`, signs every visitor in as "Demo Agent", and turns off email. Requests you submit are kept in a temp file so the status page works.

## What changed for this public copy

- Real agent names, emails, phone numbers and MLS addresses were replaced with invented ones.
- Added demo mode (`src/lib/fixtures.ts`, `src/lib/auth/session.ts`, `src/lib/auth/require.ts`, `src/lib/mail/send.ts`, a banner in `src/app/layout.tsx`).
- The hourly GitHub Actions job that called the production worker was moved to `docs/original/` so it can't run.
- The original README, setup guide and handoff notes are in `docs/original/`. Git history was not carried over.

Brand marks and sample flyer previews belong to Leslie Cain Realty and are shown with permission for portfolio purposes only.
