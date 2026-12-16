/**
 * Sheets helpers for the standalone setup/migration scripts.
 *
 * Kept separate from src/lib/sheets.ts because these run under plain Node
 * (no Next.js, no bundler, no "server-only"), and because they need write
 * operations — adding tabs, formatting — that the web app never performs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JWT } from "google-auth-library";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const API = "https://sheets.googleapis.com/v4/spreadsheets";

/** Load .env.local / .env by hand so the scripts need no extra flags or deps. */
export function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) continue;

    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;

      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

export function requireEnv(names) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(
      `\nMissing required environment variable(s): ${missing.join(", ")}\n` +
        `Add them to .env.local in the project root. See SETUP.md.\n`,
    );
    process.exit(1);
  }
}

let client = null;

async function token() {
  if (!client) {
    client = new JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: (process.env.GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
  }
  const { token: accessToken } = await client.getAccessToken();
  return accessToken;
}

async function call(pathSuffix, init) {
  const sheetId = process.env.GOOGLE_SHEET_ID;
  const response = await fetch(`${API}/${sheetId}${pathSuffix}`, {
    ...init,
    headers: {
      ...init?.headers,
      Authorization: `Bearer ${await token()}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Sheets API ${response.status}\n${body.slice(0, 1000)}`);
  }
  return response.json();
}

/** Map of existing tab title -> { sheetId, rowCount, columnCount }. */
export async function getTabs() {
  const data = await call(
    "?fields=sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))",
  );
  const tabs = new Map();
  for (const sheet of data.sheets ?? []) {
    const { sheetId, title, gridProperties } = sheet.properties;
    tabs.set(title, {
      sheetId,
      rowCount: gridProperties?.rowCount ?? 0,
      columnCount: gridProperties?.columnCount ?? 0,
    });
  }
  return tabs;
}

/** A1 column letter for a 1-based column index: 1 -> A, 27 -> AA. */
export function columnLetter(count) {
  let n = count;
  let out = "";
  while (n > 0) {
    const remainder = (n - 1) % 26;
    out = String.fromCharCode(65 + remainder) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/**
 * Grow a tab's grid so a write will fit.
 *
 * A fresh tab is 1000 rows x 26 columns, and values.update does NOT expand it —
 * it fails with "exceeds grid limits". (values.append does expand, which is why
 * the portal's own request writes never hit this.) Only ever grows: shrinking
 * a grid deletes cells.
 */
export async function ensureGridSize(tab, tabInfo, neededRows, neededColumns) {
  const rowCount = Math.max(tabInfo.rowCount, neededRows);
  const columnCount = Math.max(tabInfo.columnCount, neededColumns);

  if (rowCount === tabInfo.rowCount && columnCount === tabInfo.columnCount) {
    return tabInfo;
  }

  await batchUpdate([
    {
      updateSheetProperties: {
        properties: {
          sheetId: tabInfo.sheetId,
          gridProperties: { rowCount, columnCount },
        },
        fields: "gridProperties.rowCount,gridProperties.columnCount",
      },
    },
  ]);

  return { ...tabInfo, rowCount, columnCount };
}

export async function batchUpdate(requests) {
  if (requests.length === 0) return null;
  return call(":batchUpdate", {
    method: "POST",
    body: JSON.stringify({ requests }),
  });
}

export async function writeRange(a1Range, rows) {
  return call(
    `/values/${encodeURIComponent(a1Range)}?valueInputOption=RAW`,
    { method: "PUT", body: JSON.stringify({ values: rows }) },
  );
}

export async function clearRange(a1Range) {
  return call(`/values/${encodeURIComponent(a1Range)}:clear`, {
    method: "POST",
    body: "{}",
  });
}

export async function readRange(a1Range) {
  const data = await call(
    `/values/${encodeURIComponent(a1Range)}?majorDimension=ROWS`,
  );
  return data.values ?? [];
}

/** Write a large block in chunks — one giant request can exceed API limits. */
export async function writeRowsChunked(
  tab,
  rows,
  startRow,
  columnCount,
  chunkSize = 500,
) {
  const lastColumn = columnLetter(columnCount);

  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const chunk = rows.slice(offset, offset + chunkSize);
    const first = startRow + offset;
    const last = first + chunk.length - 1;
    await writeRange(`${tab}!A${first}:${lastColumn}${last}`, chunk);
    process.stdout.write(`    wrote rows ${first}-${last} of ${tab}\n`);
  }
}

/**
 * Minimal RFC 4180 CSV parser — handles quoted fields, embedded commas,
 * doubled quotes and CRLF. The LCR exports contain addresses with commas, so
 * a naive split() would silently corrupt the data.
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  const content = text.replace(/^﻿/, "");

  for (let i = 0; i < content.length; i += 1) {
    const char = content[i];

    if (inQuotes) {
      if (char === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((entry) => entry.some((cell) => cell.trim() !== ""));
}

/** Re-order CSV columns to match the sheet's header order, dropping extras. */
export function alignToHeaders(csvRows, headers) {
  const [csvHeader, ...body] = csvRows;
  const index = new Map(
    csvHeader.map((name, position) => [name.trim(), position]),
  );

  const unknown = headers.filter((column) => !index.has(column));
  return {
    unknown,
    rows: body.map((row) =>
      headers.map((column) => {
        const position = index.get(column);
        return position === undefined ? "" : (row[position] ?? "").trim();
      }),
    ),
  };
}
