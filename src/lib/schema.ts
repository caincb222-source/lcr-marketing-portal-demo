/**
 * Typed view over the canonical sheet schema.
 *
 * The definitions live in sheet-schema.mjs (plain JS) so the standalone Node
 * scripts can import the exact same thing without a build step. This file just
 * puts TypeScript types on them for the app.
 */
import * as raw from "./sheet-schema.mjs";

export const TABS: {
  services: string;
  listings: string;
  soldListings: string;
  agents: string;
  requests: string;
  briefs: string;
  soldArchive: string;
  rosterSeen: string;
  suppressions: string;
  sendLog: string;
  sendQueue: string;
  clients: string;
  openHouses: string;
  openHouseVisits: string;
  presentations: string;
  presentationViews: string;
} = raw.TABS;

export const HEADERS: Record<string, string[]> = raw.HEADERS;

export const SERVICE_SEED: Record<string, string | number>[] = raw.SERVICE_SEED;

export const serviceSeedToRow: (
  seed: Record<string, unknown>,
) => string[] = raw.serviceSeedToRow;
