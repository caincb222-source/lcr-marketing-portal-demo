# Handoff

What this build does and doesn't do, what changed from the original spec, and
what still needs a decision or a separate session.

---

## The loop this closes — and the piece that closes it

This repo is the front half:

```
agent submits  ─▶  row appended to Requests, status = pending
```

The back half is **not built here** and is what makes the feature real:

```
every 15–30 min  ─▶  read Requests where status = pending
                 ─▶  set status = processing
                 ─▶  fill the Canva template, export PNG
                 ─▶  email it to agent_email
                 ─▶  set status = complete, output_url = <link>
```

That belongs in a separate Claude/Cowork session updating the existing
`lcr-canva-filler` and `lcr-listing-sweeper` skills to poll this Google Sheet on
the same cadence as the daily sweep. Everything below is what that session
needs to know.

### Reading the queue

The sheet is the one shared by the service account (see SETUP.md). The
fulfillment session can reach it either through the Google Drive connector or
through the Sheets REST API with the same service-account credentials.

`Requests` tab columns, in order:

| # | Column | Written by | Notes |
| --- | --- | --- | --- |
| A | `request_id` | portal | e.g. `LCR-M7K2QX9F`. Generated app-side, unique. |
| B | `submitted_at` | portal | ISO 8601, UTC |
| C | `service` | portal | the `service_id` slug — join to the `Services` tab |
| D | `listing_mls_id` | portal | join to `Listings` or `SoldListings` |
| E | `listing_address` | portal | denormalized so the sheet is readable at a glance |
| F | `agent_name` | portal | **the roster's canonical spelling**, not what was typed |
| G | `agent_email` | portal | where the finished asset goes |
| H | `extra_fields` | portal | JSON, only the fields the service declared |
| I | `status` | **worker** | `pending` → `processing` → `complete` / `failed` |
| J | `output_url` | **worker** | link to the exported PNG |
| K | `notes` | **worker** | errors and flags — shown to the agent when status is `failed` |

The worker only ever writes columns I, J and K. Column F is guaranteed to match
an `agent_name` in the `Agents` tab exactly, so the phone and headshot lookup is
a direct match with no fuzzy logic needed.

The status page reads these live and is uncached, so the agent sees a change the
moment the worker writes it.

### Routing by service, not by slug

Look the request's `service` up in the `Services` tab and use:

- `canva_template_id` — which brand template to duplicate
- `fulfillment_skill` — which skill handles it (`lcr-canva-filler` today)
- `listing_source` — `active` means read `Listings`, `sold` means read
  `SoldListings`, `none` means there's no listing at all

That last one matters: it's how a future non-Canva service (a listing
description, a social caption) routes correctly without the worker growing a
hardcoded list of slugs.

### Canonical field mapping

Unchanged from the existing skill, restated so nothing drifts:

| Field | Source |
| --- | --- |
| `address` | `Listings`/`SoldListings.address` |
| `city_state` | `city` + `state` |
| `price` | `list_price` (new_listing / open_house) |
| `sold_price` | `sold_price` (just_sold) |
| `beds` / `baths` / `sqft` | listing row — **see the -1 note below** |
| `features` | 5 fixed lines derived from the public listing description on lesliecainrealty.com — never invented |
| `agent_name` / `agent_phone` | `Agents` row matched on column F |
| `agent_headshot` | `Agents.headshot_url` |
| `event_datetime` | **from the request**, `extra_fields.event_datetime` — open_house only |
| `hero_photo`, `photo_2`, `photo_3` | listing photos |
| `days_on_market` / `sold_date` | just_sold, optional |

**The -1 sentinel.** The Lofty exports use `-1` (occasionally `0`) for beds,
baths and sqft on rows where those don't apply — land, lots, commercial. That's
76 of the 221 active listings and 205 of the 1,125 sold ones, so roughly a
third. The portal suppresses them, but anything pushing these values into a
Canva template needs to do the same or it will print "-1 bd · -1 ba" on a
flyer. Treat any non-positive value as "leave this field blank".

**Request IDs are minted by the portal only.** They match
`LCR-` + 8 characters from an unambiguous alphabet, and `/status/<id>` rejects
anything that doesn't before it even reads the sheet. A hand-written row with
an ID like `TEST-0001` will never be findable from the status page. The worker
should only ever *update* rows the portal created, never invent its own.

`event_datetime` was the gap flagged in the original spec: it exists in no
database and had no way to be collected. The open_house form now asks for it as
a required field, and it arrives in `extra_fields` as
`{"event_datetime":"Saturday, Aug 23 · 2–4 PM"}` — free text, exactly as the
agent wants it printed.

---

## Changed from the spec: Google Sheets instead of Airtable

Sheets was chosen over the spec's Airtable default. That's a real trade and
these are the consequences worth knowing:

**What Sheets doesn't have, and what replaced it**

| Airtable feature the spec assumed | What this build does instead |
| --- | --- |
| Autonumber primary key on `Requests` | App-generated `LCR-XXXXXXXX` IDs. A read-then-increment would race under concurrent submissions; this can't. |
| Linked records (`service` → Services, `agent` → Agents) | Plain text slugs and names. Referential integrity is enforced in the submit route, not by the store. |
| Field types and validation | All cells are text. Everything is validated in `src/app/api/requests/route.ts` before the row is written. |
| Record limits | None to worry about — the 1,125 sold listings that would have blown Airtable's 1,000-record free tier fit fine. |

**Columns added beyond the spec's schema**

- `Services.description` — one line of tile copy
- `Services.sort_order` — gallery ordering
- `Services.listing_source` — `active` / `sold` / `none`. The spec said "for
  just_sold search SoldListings, otherwise Listings"; making that a column
  instead of a rule in code is what lets a listing-less service exist later
  without a rebuild.
- `Requests.listing_address` — denormalized so the sheet is legible without
  cross-referencing MLS IDs

**Still true either way:** the CSVs remain the source of truth for the daily
sweep. `npm run sheet:migrate` pushes them into the sheet and can be re-run any
time the sweep refreshes them. Deciding whether to eventually retire the CSVs is
open (below).

---

## Access control as built

Per your call: agent-name validation, no site-wide passphrase.

- A submission is rejected (403) unless `agent_name` matches an `Agents` row by
  full name or by one of its `name_aliases`, case-insensitively.
- The stored name is the roster's spelling, not the submitted string.
- The listing must exist in the table that service draws from, or the
  submission is rejected (400).
- Only fields the service declared in `required_fields` are stored; anything
  else in the payload is dropped.
- Rate limits: 12 submissions/hour per IP, 6/hour per email address.
- The site sends `noindex, nofollow`.

**The honest limitation:** rate limiting is in-memory and therefore
per-server-instance, so a determined abuser hitting a scaled-out deployment gets
more through than those numbers suggest. It's a speed bump on an unlisted URL,
not a security boundary — the roster check is the real gate. If it ever gets
abused, swap the store in `src/lib/rate-limit.ts` for Vercel KV; the callers
don't change. And anyone with the link can browse the gallery and search
listings; nothing there isn't already public MLS data.

If you want the shared passphrase after all, it's small: one middleware file,
one env var, a cookie.

---

## Compliance constraints wired into future phases

Recorded here so they ship with the phase instead of being retrofitted.

- **Phase 2 — yard-sign riders.** A QR code is contact information under 22
  TAC 535.155(b)(4) ("scan code"), and on a rider it is likely the largest
  contact element, so the broker-name half-size rule measures against the QR,
  not the phone number (the render assertion already tags it
  `data-contact-type="scan"`). A rider carrying a name, phone, or scan code
  is not a directional sign and gets no exemption. Placing any sign needs the
  owner's WRITTEN consent — TRELA 1101.652(b)(18).
- **Phase 2 — public listing pages (`/l/[mls]`).** Build the clock into the
  route from the first commit: an ad offering a listed property must stop
  within 10 days of the listing agreement ending, and any ad 10+ days after
  closing must show current status — 535.155(d)(14),(d)(15). The route needs
  an expiry check and a status banner, or a static page violates both by
  existing.
- **Phase 5 — automated email.** Past clients and open-house visitors are
  not "current clients," so those sends are advertisements: full name +
  half-size broker name in the HTML itself (535.155(b)(1)(A)). The IABS link
  may NOT live in a footnote or signature block (531.20(d)) — body or
  attachment, referenced in the body. CAN-SPAM adds a valid physical postal
  address, ad identification, and a working opt-out in every message.
- **Phase 6 — market/area reports.** No schools, crime, or demographics —
  school ratings are a recognized proxy for race in fair-housing cases, and
  TRELA 1101.652(b)(32) reaches steering by content. Restrict reports to
  price, inventory, days on market, and absorption.

## Still open

1. **Send policy — needs your explicit yes.** The spec's default is for the
   worker to email the finished asset straight to the requesting agent rather
   than leaving a draft for you. That's a deliberate deviation from the standing
   "draft, never send" rule, and the whole point of the feature dies if every
   order waits on you. It's also a genuinely different case: a private,
   personal delivery the agent asked for by name, not public-facing content.
   Nothing in this repo sends anything, so nothing is blocked today — but the
   fulfillment session shouldn't go live until you've said yes on the record.
   Consider bcc'ing yourself for the first few weeks.
2. **Real thumbnails.** The five gallery tiles use on-brand SVG placeholders in
   `public/thumbnails/`. Swap `Services.thumbnail_url` for exported Canva
   previews whenever you have them — it's a cell edit, no deploy.
3. **The four coming-soon templates.** `new_listing`, `just_sold`,
   `price_drop`, `under_contract` are seeded as `coming_soon`. Build the Canva
   template, paste its ID into `canva_template_id`, flip `status` to `live`.
   That's the whole process — no deploy, no code.
4. **The Lofty nav link.** Add the Vercel URL to the hidden Marketing area once
   you've deployed.
5. **CSV retirement.** The sweep still writes CSVs and `sheet:migrate` pushes
   them across. Whether the sheet eventually becomes the sole source of truth is
   your call and isn't urgent.

---

## Smoke test after deploying

1. Open the gallery — five tiles, one clickable.
2. Order an open-house flyer against a real listing.
3. Confirm the row appears in `Requests` with `status = pending` and the right
   agent name, email, MLS ID and `event_datetime`.
4. In the sheet, set that row's `status` to `complete` and put any URL in
   `output_url`.
5. Reload `/status/<the reference number>` — it should flip to "It's on its way"
   with a working link.

Step 4–5 is exactly the write the fulfillment worker will be doing, so passing
it means the contract between the two halves holds.
