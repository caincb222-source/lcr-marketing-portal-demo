# LCR Marketing Studio

A self-serve marketing portal for Leslie Cain Realty, a 38-agent real estate brokerage in East Texas. Agents request a flyer, social pack or market brief, and a finished, brand-compliant file comes back after a one-click review. Built by Caleb Cain with Claude Code.

**Live demo:** https://lcr-marketing-portal-demo.onrender.com
(Runs on invented sample data. Nothing is emailed or saved. The free host may take about 30 seconds to wake up.)

![Gallery of marketing pieces](docs/screenshots/01-gallery.png)

## Why it exists

Every flyer and post for 38 agents went through one marketing coordinator. The portal turns each request into an automated pipeline, so routine pieces get made without hand work and review takes one click.

## How it works

```mermaid
flowchart LR
    A["Agent picks a design<br/>and a listing"] --> B["Google Sheet<br/>request queue"]
    B --> C["Hourly worker<br/>claims the request"]
    C --> D{"Compliance check<br/>TREC, Fair Housing, photos"}
    D -- "fails" --> E["Held, with the<br/>reason on the row"]
    D -- "passes" --> F["Rendered to PNG / PDF<br/>in headless Chromium"]
    F --> G["Review email<br/>one-click approve"]
    G --> H["Finished file<br/>emailed to the agent"]
```

## What it does

- **15 marketing pieces:** open house, coming soon, back on market and recap flyers, social packs, area market briefs, relocation guides, cost-to-own sheets and more, each in several designs.
- **Fills itself in:** price, photos, beds, baths and agent details come from the listing feed, so agents type almost nothing.
- **Compliance built in:** flyers that would break Texas Real Estate Commission advertising rules are held automatically, with the reason shown.
- **Secure sign-in:** agents sign in with a one-time email code; who submitted a request comes from the session, never from the form.
- **One door for email:** every message passes the same suppression list, daily cap, unsubscribe footer and audit log.

## Screenshots

| Request form | Design choices |
| --- | --- |
| ![Request form](docs/screenshots/02-request-form.png) | ![Template variants](docs/screenshots/03-template-variants.png) |

| Data tools | Listing tools |
| --- | --- |
| ![Data tools](docs/screenshots/05-data-tools.png) | ![Listing tools](docs/screenshots/04-listing-tools.png) |

## Built with

Next.js 15 and React 19 in TypeScript · Tailwind CSS · Google Sheets API as the data store · Playwright with serverless Chromium for rendering · Vercel and Vercel Blob · GitHub pull requests for every change

## Engineering highlights

- **Small, revertible releases:** each new layout shipped in three pull requests (the module, then the render path, then the switch), so any step can be rolled back on its own.
- **Layout stress tests:** a harness renders tricky cases (long addresses, missing beds and baths, extra stat chips) and checks spacing numerically before anything ships.
- **Fails safe:** if the agent roster can't be read, the visitor is treated as signed out, and approval links are signed and expire.

## Status

Production was paused after Coldwell Banker Apex acquired the brokerage's Lindale office. This public copy runs on invented agents and listings; the production repository stays private because it holds real client and agent data.
