import "server-only";
import { JWT } from "google-auth-library";
import { fixtureAppend, fixtureTab, isFixtureMode } from "@/lib/fixtures";

/**
 * Minimal Google Sheets v4 client.
 *
 * Auth is a service account (JWT) rather than OAuth, so the Vercel deployment
 * needs no interactive login — Bob shares the sheet with the service account's
 * email once and it just works. See SETUP.md.
 */

const SCOPES = ["https://www.googleapis.com/auth/spreadsheets"];
const API = "https://sheets.googleapis.com/v4/spreadsheets";

/** Thrown when the sheet env vars are missing, so the UI can say so plainly. */
export class SheetNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(`Google Sheet is not connected yet. Missing: ${missing.join(", ")}`);
    this.name = "SheetNotConfiguredError";
  }
}

export class SheetApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SheetApiError";
  }
}

type Config = {
  clientEmail: string;
  privateKey: string;
  sheetId: string;
};

function readConfig(): Config {
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "";
  const rawKey = process.env.GOOGLE_PRIVATE_KEY ?? "";
  const sheetId = process.env.GOOGLE_SHEET_ID ?? "";

  const missing: string[] = [];
  if (!clientEmail) missing.push("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  if (!rawKey) missing.push("GOOGLE_PRIVATE_KEY");
  if (!sheetId) missing.push("GOOGLE_SHEET_ID");
  if (missing.length > 0) throw new SheetNotConfiguredError(missing);

  return {
    clientEmail,
    // Vercel env vars store the key as one line with literal \n sequences.
    privateKey: rawKey.replace(/\\n/g, "\n"),
    sheetId,
  };
}

export function isSheetConfigured(): boolean {
  if (isFixtureMode()) return true;
  try {
    readConfig();
    return true;
  } catch {
    return false;
  }
}

let cachedClient: { key: string; jwt: JWT } | null = null;

function getClient(config: Config): JWT {
  // Re-use the JWT across invocations on a warm lambda; it handles token refresh.
  if (cachedClient && cachedClient.key === config.clientEmail) {
    return cachedClient.jwt;
  }
  const jwt = new JWT({
    email: config.clientEmail,
    key: config.privateKey,
    scopes: SCOPES,
  });
  cachedClient = { key: config.clientEmail, jwt };
  return jwt;
}

async function authorizedFetch(
  path: string,
  init?: RequestInit,
): Promise<unknown> {
  const config = readConfig();
  const jwt = getClient(config);
  const { token } = await jwt.getAccessToken();

  const response = await fetch(`${API}/${config.sheetId}${path}`, {
    ...init,
    headers: {
      ...init?.headers,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.text();
    throw new SheetApiError(
      `Sheets API ${response.status}: ${body.slice(0, 400)}`,
      response.status,
    );
  }
  return response.json();
}

/** Read every populated row of a tab, header row included. */
export async function readTab(tab: string): Promise<string[][]> {
  if (isFixtureMode()) return fixtureTab(tab);

  // Bare tab name = "everything in this tab". An explicit A:ZZ range would be
  // rejected once a tab's grid is narrower than ZZ.
  const range = encodeURIComponent(tab);
  const data = (await authorizedFetch(
    `/values/${range}?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE`,
  )) as { values?: unknown[][] };

  return (data.values ?? []).map((row) =>
    row.map((cell) => (cell === null || cell === undefined ? "" : String(cell))),
  );
}

/** Append one row to the bottom of a tab. Used for the request queue. */
export async function appendRow(tab: string, row: string[]): Promise<void> {
  if (isFixtureMode()) {
    fixtureAppend(tab, row);
    return;
  }

  // values:append grows the grid on its own, unlike values.update.
  const range = encodeURIComponent(tab);
  await authorizedFetch(
    `/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      body: JSON.stringify({ values: [row] }),
    },
  );
}

/** Overwrite a contiguous range, e.g. `Requests!A5:K5`. */
export async function writeRange(
  a1Range: string,
  rows: string[][],
): Promise<void> {
  const range = encodeURIComponent(a1Range);
  await authorizedFetch(`/values/${range}?valueInputOption=RAW`, {
    method: "PUT",
    body: JSON.stringify({ values: rows }),
  });
}

/**
 * Turn a sheet's rows into objects keyed by its header row.
 * Tolerant of extra columns Bob adds by hand and of short (ragged) rows.
 */
export function rowsToObjects(rows: string[][]): Record<string, string>[] {
  if (rows.length === 0) return [];
  const [header, ...body] = rows;
  const keys = header.map((key) => key.trim());

  return body
    .filter((row) => row.some((cell) => cell.trim() !== ""))
    .map((row) => {
      const record: Record<string, string> = {};
      keys.forEach((key, index) => {
        if (key) record[key] = (row[index] ?? "").trim();
      });
      return record;
    });
}

/** A1 column letter for a 1-based index: 1 -> A, 27 -> AA. */
export function columnLetter(index: number): string {
  let n = index;
  let out = "";
  while (n > 0) {
    const remainder = (n - 1) % 26;
    out = String.fromCharCode(65 + remainder) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/**
 * Read just row 1 of a tab.
 *
 * Lets the submit path reconcile the sheet's real column order against the
 * schema without pulling the whole tab down — Requests grows without bound.
 */
export async function readHeaderRow(tab: string): Promise<string[]> {
  if (isFixtureMode()) return fixtureTab(tab)[0] ?? [];

  const range = encodeURIComponent(`${tab}!1:1`);
  const data = (await authorizedFetch(
    `/values/${range}?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE`,
  )) as { values?: unknown[][] };

  return (data.values?.[0] ?? []).map((cell) =>
    cell === null || cell === undefined ? "" : String(cell),
  );
}

/**
 * Make sure a tab exists with its header row. Returns true only when it had
 * to create it.
 *
 * scripts/setup-sheet.mjs does the same job, but it needs a Google credential
 * on whoever's machine runs it and the only copy of that credential lives in
 * Vercel. Without this, adding a tab to the schema means somebody building it
 * by hand in the Sheets UI and getting the column order exactly right - and
 * every read in this codebase is positional, so a column out of order is a
 * silent corruption rather than an error.
 *
 * It never touches a tab that already exists, so it is safe to call on every
 * sync.
 */
export async function ensureTab(
  tab: string,
  headers: readonly string[],
): Promise<boolean> {
  if (isFixtureMode()) return false;

  const meta = (await authorizedFetch("?fields=sheets.properties.title")) as {
    sheets?: { properties?: { title?: string } }[];
  };
  const titles = (meta.sheets ?? []).map((sheet) => sheet.properties?.title ?? "");
  if (titles.includes(tab)) return false;

  await authorizedFetch(":batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: tab,
              /* A new sheet defaults to 1000 x 26, and values.update refuses
                 to write outside the grid rather than growing it. SoldArchive
                 alone is already past 1000 rows and 26 columns, so size it on
                 the way in and let ensureGrid handle the rest later. */
              gridProperties: {
                rowCount: 2000,
                columnCount: Math.max(26, headers.length),
                frozenRowCount: 1,
              },
            },
          },
        },
      ],
    }),
  });

  await writeRange(`${tab}!A1:${columnLetter(headers.length)}1`, [[...headers]]);
  return true;
}

/**
 * Grow a tab's grid so a write of this shape fits. Returns true if it grew.
 *
 * values.update never grows a grid: it rejects the whole write with
 * "tried writing to column [AA]" and changes nothing. That is the right
 * default -- a silent truncation would be far worse -- but it means every
 * caller that can outgrow its tab has to say so first. This has bitten twice
 * already: appending lcr_side took SoldListings to 27 columns, and the sold
 * archive is past the 1000-row default.
 *
 * Grid size only; it never touches a cell.
 */
export async function ensureGrid(
  tab: string,
  minRows: number,
  minColumns: number,
): Promise<boolean> {
  if (isFixtureMode()) return false;

  const meta = (await authorizedFetch(
    "?fields=sheets.properties(sheetId,title,gridProperties)",
  )) as {
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  };

  const found = (meta.sheets ?? []).find(
    (sheet) => sheet.properties?.title === tab,
  );
  if (!found?.properties || found.properties.sheetId === undefined) {
    throw new SheetApiError(`Tab "${tab}" does not exist`, 404);
  }

  const rowCount = found.properties.gridProperties?.rowCount ?? 0;
  const columnCount = found.properties.gridProperties?.columnCount ?? 0;
  if (rowCount >= minRows && columnCount >= minColumns) return false;

  await authorizedFetch(":batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      requests: [
        {
          updateSheetProperties: {
            properties: {
              sheetId: found.properties.sheetId,
              gridProperties: {
                rowCount: Math.max(rowCount, minRows),
                columnCount: Math.max(columnCount, minColumns),
              },
            },
            fields: "gridProperties.rowCount,gridProperties.columnCount",
          },
        },
      ],
    }),
  });

  return true;
}
