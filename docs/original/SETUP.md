# Setup

Everything here is one-time. Budget about 30 minutes. Nothing costs money.

At the end you'll have: a Google Sheet you can open and edit, a portal deployed
on Vercel that reads and writes it, and the listing/agent data loaded.

---

## 1. Create the spreadsheet

Do this in **your own** Google Drive, signed in as yourself.

1. Go to [sheets.new](https://sheets.new).
2. Name it **LCR Marketing Portal**.
3. Copy the ID out of the URL — the long string between `/d/` and `/edit`:
   `https://docs.google.com/spreadsheets/d/`**`1AbC...xyz`**`/edit`

Leave the tabs alone. The setup script creates them.

> Why you create it and not the script: a spreadsheet created by a service
> account is *owned* by that service account, and service accounts have no
> Drive interface. It would exist but you'd never be able to open it.

---

## 2. Make a service account

This is the robot identity the website uses to read and write your sheet.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and sign
   in with the same Google account.
2. Create a project — top bar, project dropdown, **New Project**. Call it
   `lcr-marketing-portal`. Create, then make sure it's the selected project.
3. Enable the API: search **Google Sheets API** in the top search bar, open it,
   click **Enable**.
4. Go to **APIs & Services → Credentials → Create Credentials → Service
   account**.
   - Name: `lcr-portal`
   - Skip the optional "grant access" steps — click **Done**.
5. Click the new service account, open the **Keys** tab, then **Add key →
   Create new key → JSON**. A `.json` file downloads. **This file is a
   password.** Don't email it, don't commit it, don't put it in the LCR
   MARKETING folder.

Open that JSON in Notepad. You need two values from it:

- `"client_email"` — something like `lcr-portal@lcr-marketing-portal.iam.gserviceaccount.com`
- `"private_key"` — a long block starting `-----BEGIN PRIVATE KEY-----\n`

---

## 3. Share the sheet with the service account

Back in the spreadsheet: **Share**, paste the `client_email` address, set it to
**Editor**, untick "Notify people", **Share**.

Skipping this is the single most common way this fails. The portal will report
a 403 from the Sheets API.

---

## 4. Local environment

In this folder, copy `.env.example` to `.env.local` and fill in the three
values:

```
GOOGLE_SERVICE_ACCOUNT_EMAIL=lcr-portal@lcr-marketing-portal.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEv...\n-----END PRIVATE KEY-----\n"
GOOGLE_SHEET_ID=1AbC...xyz
```

Two things that trip people up:

- Keep `GOOGLE_PRIVATE_KEY` in **double quotes**, and keep the `\n` sequences
  exactly as they appear in the JSON — don't turn them into real line breaks.
- If `LCR_FIXTURES=1` is still in `.env.local`, delete that line. It makes the
  portal ignore the sheet and use sample data.

---

## 5. Build the sheet and load the data

```bash
npm install
```

```bash
npm run sheet:setup
```

That creates the five tabs (`Services`, `Listings`, `SoldListings`, `Agents`,
`Requests`), writes and freezes the header rows, and seeds the five services —
`open_house` live, the other four `coming_soon`. Re-running it never deletes
anything.

```bash
npm run sheet:migrate
```

That loads the CSVs from `C:\Users\cainc\Claude\Projects\LCR MARKETING`:

| File | Tab | Rows as of this build |
| --- | --- | --- |
| `listings_active.csv` | `Listings` | 221 |
| `listings_sold.csv` | `SoldListings` | 1,125 |
| `agents_database.csv` | `Agents` | 46 |

It **replaces** the data rows each time, so re-run it whenever the sweep
refreshes the CSVs. Add `--dry-run` to parse without writing, or
`--dir "path"` if the CSVs move.

Open the sheet and have a look — it should be full of your real listings.

---

## 6. Run it locally

```bash
npm run dev
```

Open <http://localhost:3000>. Order an open-house flyer for a real listing. The
new row should appear in the `Requests` tab within a second, with status
`pending`.

---

## 7. Deploy to Vercel

1. Put this folder in a Git repo and push it (GitHub is easiest). `.gitignore`
   already excludes `.env.local` and any `service-account*.json`.
2. At [vercel.com/new](https://vercel.com/new), import the repo. Framework
   detection will say Next.js — leave the defaults.
3. Before deploying, open **Environment Variables** and add the same three:
   `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_ID`.
   Paste the private key with its `\n` sequences intact, no surrounding quotes
   in the Vercel field. Apply them to Production, Preview and Development.
4. Deploy. You'll get a URL like `lcr-marketing-portal.vercel.app`.
5. Order one flyer on the live URL and confirm the row lands in the sheet.

That URL is what goes in the hidden Marketing nav on the Lofty site.

### A custom domain, later

Vercel → project → **Settings → Domains** → add `tools.lesliecainrealty.com`,
then add the CNAME it gives you wherever LCR's DNS lives. Nothing in the code
changes.

---

## Rotating the key

If the JSON key ever leaks: Google Cloud Console → service account → **Keys** →
delete the old key, create a new one, update `.env.local` and the three Vercel
variables. Nothing else needs to change, and no data is lost.

---

## When something's wrong

| What you see | Usually means |
| --- | --- |
| "Not connected yet" on every page | One of the three env vars is missing or empty |
| `Sheets API 403` in the logs | The sheet isn't shared with the service account as Editor |
| `Sheets API 404` | `GOOGLE_SHEET_ID` is wrong |
| `error:1E08010C:DECODER routines::unsupported` | The private key lost its `\n` sequences |
| Gallery is empty | `sheet:setup` hasn't run, or every service row is `hidden` |
| Typeahead finds nothing | `sheet:migrate` hasn't run, or you typed fewer than 2 characters |
