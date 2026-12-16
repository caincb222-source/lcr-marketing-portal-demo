# LCR Marketing Studio

An internal, self-serve portal where Leslie Cain Realty agents request marketing
assets. Agents pick a piece from a gallery, say which listing it's for, and the
finished graphic arrives by email a short while later.

The site's only job is **collect the request and show its status**. It never
touches Canva and never sends email — a separate Claude-driven fulfillment
worker does that. See [HANDOFF.md](HANDOFF.md).

## How it fits together

```
Agent's phone  ─▶  Next.js on Vercel  ─▶  Google Sheet
                    (this repo)            "LCR Marketing Portal"
                                             │
                                             │  polled every 15–30 min
                                             ▼
                                   Claude fulfillment worker
                                   (lcr-canva-filler + Canva + Gmail)
                                   — not in this repo
```

## Pages

| Route | What it is |
| --- | --- |
| `/` | Gallery of services. `live` tiles are clickable, `coming_soon` tiles are greyed with a badge. |
| `/request/[service_id]` | The three-field form (plus any extra questions the service declares). |
| `/request/[service_id]/confirmation` | "We're on it", with the reference number. |
| `/status/[request_id]` | Live status of one request, read straight from the sheet. |

API routes back the typeaheads (`/api/agents`, `/api/listings`) and the
submission (`POST /api/requests`).

## Adding a new service — no code required

Everything about a service lives in the `Services` tab of the sheet. To add
one, add a row:

| Column | Notes |
| --- | --- |
| `service_id` | slug, e.g. `just_sold` |
| `display_name` | shown on the tile |
| `description` | one line under the title |
| `category` | `flyer` today; anything later |
| `thumbnail_url` | `/thumbnails/*.svg` in this repo, or any image URL |
| `status` | `live`, `coming_soon`, or `hidden` |
| `sort_order` | gallery order, low first |
| `listing_source` | `active`, `sold`, or `none` — picks which table the listing typeahead searches, or drops the listing field entirely |
| `required_fields` | JSON array of extra questions (see below) |
| `canva_template_id` | for the fulfillment worker; blank for non-Canva services |
| `fulfillment_skill` | which Claude skill handles it, e.g. `lcr-canva-filler` |

`required_fields` is what makes non-flyer services possible without a rebuild.
It's a JSON array; each entry renders as a form field:

```json
[
  {
    "name": "event_datetime",
    "label": "Open house date & time",
    "type": "text",
    "required": true,
    "placeholder": "Saturday, Aug 23 · 2–4 PM",
    "help": "Type it exactly the way you want it printed on the flyer.",
    "maxLength": 80
  }
]
```

`type` accepts `text`, `textarea`, `date`, `datetime-local`, or `select`
(with an `options` array). Whatever the agent enters lands in the request's
`extra_fields` cell as JSON. Only declared field names are stored — anything
else in a submission is dropped.

A service with `listing_source: none` and a couple of `required_fields` is a
complete non-Canva service (a listing-description request, say) with no code
change at all.

## Commands

```bash
npm run dev
```

```bash
npm run build
```

```bash
npm run sheet:setup
```

```bash
npm run sheet:migrate
```

`sheet:setup` creates the tabs, headers and seed services. `sheet:migrate`
loads the listing and agent CSVs. Both are safe to re-run — see
[SETUP.md](SETUP.md).

## Previewing without Google credentials

Set `LCR_FIXTURES=1` in `.env.local` and run `npm run dev`. The whole portal
works against a handful of sample rows — gallery, typeaheads, validation,
submission and status all take their real code paths, just with a different
transport under them. Fixture mode is hard-disabled when `NODE_ENV` is
`production`.

## Notes

- **Fonts.** Barlow Semi Condensed comes from `next/font/google`. Cinzel is
  self-hosted from `src/app/fonts/` because Google's static-instance URLs for it
  currently 404 and Next silently substitutes a fallback when a font download
  fails — which would ship every headline in the wrong face without the build
  going red. If Barlow ever does the same, self-host it the same way.
- **Colors** are `#8A1717` / `#000000` / `#FFFFFF`, defined once as Tailwind
  theme tokens in `src/app/globals.css`. There is no gold anywhere.
- **Caching.** Reference data (services, agents, listings) is cached in memory
  for five minutes per server instance. Request status is never cached.
