import "server-only";
import {
  appendRow,
  columnLetter,
  readHeaderRow,
  readTab,
  rowsToObjects,
  writeRange,
} from "@/lib/sheets";
import { HEADERS, TABS } from "@/lib/schema";
import { cached, DEFAULT_TTL_MS } from "@/lib/cache";
import { generateRequestId } from "@/lib/id";
import type {
  Agent,
  ExtraField,
  Listing,
  ListingOption,
  ListingSource,
  MarketingRequest,
  RequestStatus,
  Service,
  ServiceStatus,
  SoldListing,
} from "@/lib/types";
import { REQUEST_STATUSES } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function parseExtraFields(json: string): ExtraField[] {
  if (!json.trim()) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (field): field is ExtraField =>
        typeof field === "object" &&
        field !== null &&
        typeof field.name === "string" &&
        typeof field.label === "string",
    );
  } catch {
    // A malformed cell should not take the form down — the worker will flag it.
    return [];
  }
}

/**
 * The Lofty exports use -1 (and sometimes 0) to mean "not applicable" — land,
 * lots and commercial rows have no beds or baths. Left alone it renders as
 * "-1 bd · -1 ba", which is worse than showing nothing. Affects roughly a
 * third of the active listings.
 */
function stat(value: string): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  const amount = Number(trimmed);
  if (Number.isNaN(amount)) return trimmed;
  return amount > 0 ? trimmed : "";
}

export function formatPrice(value: string): string {
  const digits = value.replace(/[^0-9.]/g, "");
  const amount = Number(digits);
  if (!digits || Number.isNaN(amount) || amount <= 0) return "";
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

/* ------------------------------------------------------------------ */
/* Services                                                            */
/* ------------------------------------------------------------------ */

export async function getServices(): Promise<Service[]> {
  return cached("services", DEFAULT_TTL_MS, async () => {
    const records = rowsToObjects(await readTab(TABS.services));

    return records
      .map((record): Service => {
        const status = record.status as ServiceStatus;
        const listingSource = record.listing_source as ListingSource;
        return {
          service_id: record.service_id ?? "",
          display_name: record.display_name || record.service_id || "Untitled",
          description: record.description ?? "",
          category: record.category || "flyer",
          thumbnail_url: record.thumbnail_url ?? "",
          status: ["live", "coming_soon", "hidden"].includes(status)
            ? status
            : "hidden",
          sort_order: Number(record.sort_order) || 999,
          listing_source: ["active", "sold", "none"].includes(listingSource)
            ? listingSource
            : "active",
          required_fields: parseExtraFields(record.required_fields ?? ""),
          canva_template_id: record.canva_template_id ?? "",
          fulfillment_skill: record.fulfillment_skill ?? "",
        };
      })
      .filter((service) => service.service_id !== "")
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order ||
          a.display_name.localeCompare(b.display_name),
      );
  });
}

/** Everything the gallery shows: live tiles plus greyed coming_soon tiles. */
export async function getVisibleServices(): Promise<Service[]> {
  const services = await getServices();
  return services.filter(
    (service) => service.status === "live" || service.status === "coming_soon",
  );
}

/** Only a live service can be requested — hidden and coming_soon are rejected. */
export async function getLiveService(
  serviceId: string,
): Promise<Service | null> {
  const services = await getServices();
  const match = services.find(
    (service) => service.service_id === serviceId && service.status === "live",
  );
  return match ?? null;
}

/* ------------------------------------------------------------------ */
/* Agents                                                             */
/* ------------------------------------------------------------------ */

export async function getAgents(): Promise<Agent[]> {
  return cached("agents", DEFAULT_TTL_MS, async () => {
    const records = rowsToObjects(await readTab(TABS.agents));
    return records
      .map((record): Agent => ({
        agent_name: record.agent_name ?? "",
        email: record.email ?? "",
        phone: record.phone ?? "",
        headshot_url: record.headshot_url ?? "",
        name_aliases: (record.name_aliases ?? "")
          .split(/[,;|]/)
          .map((alias) => alias.trim())
          .filter(Boolean),
      }))
      .filter((agent) => agent.agent_name !== "");
  });
}

/**
 * The roster check behind the soft access gate: a submitted name must resolve
 * to a real LCR agent, by full name or by a known alias.
 */
export async function findAgent(name: string): Promise<Agent | null> {
  const target = normalize(name);
  if (!target) return null;

  const agents = await getAgents();
  return (
    agents.find(
      (agent) =>
        normalize(agent.agent_name) === target ||
        agent.name_aliases.some((alias) => normalize(alias) === target),
    ) ?? null
  );
}

export async function searchAgents(
  query: string,
  limit = 8,
): Promise<Pick<Agent, "agent_name" | "email">[]> {
  const term = normalize(query);
  const agents = await getAgents();

  const scored = agents
    .map((agent) => {
      const haystacks = [agent.agent_name, ...agent.name_aliases].map(normalize);
      if (!term) return { agent, score: 2 };
      if (haystacks.some((value) => value.startsWith(term))) {
        return { agent, score: 0 };
      }
      // Match on last name / any word, not just the whole string.
      if (
        haystacks.some((value) =>
          value.split(" ").some((word) => word.startsWith(term)),
        )
      ) {
        return { agent, score: 1 };
      }
      if (haystacks.some((value) => value.includes(term))) {
        return { agent, score: 2 };
      }
      return null;
    })
    .filter((entry): entry is { agent: Agent; score: number } => entry !== null)
    .sort(
      (a, b) =>
        a.score - b.score || a.agent.agent_name.localeCompare(b.agent.agent_name),
    )
    .slice(0, limit);

  return scored.map(({ agent }) => ({
    agent_name: agent.agent_name,
    email: agent.email,
  }));
}

/* ------------------------------------------------------------------ */
/* Listings                                                           */
/* ------------------------------------------------------------------ */

async function getActiveListings(): Promise<Listing[]> {
  return cached("listings:active", DEFAULT_TTL_MS, async () => {
    const records = rowsToObjects(await readTab(TABS.listings));
    return records.filter((record) => record.mls_id) as unknown as Listing[];
  });
}

async function getSoldListings(): Promise<SoldListing[]> {
  return cached("listings:sold", DEFAULT_TTL_MS, async () => {
    const records = rowsToObjects(await readTab(TABS.soldListings));
    return records.filter((record) => record.mls_id) as unknown as SoldListing[];
  });
}

function toOption(
  listing: Listing | SoldListing,
  source: Exclude<ListingSource, "none">,
): ListingOption {
  const price =
    source === "sold"
      ? (listing as SoldListing).sold_price || listing.list_price
      : listing.list_price;

  const sold = listing as SoldListing;

  return {
    mls_id: listing.mls_id,
    address: listing.address,
    city: listing.city,
    state: listing.state,
    price: formatPrice(price ?? ""),
    beds: stat(listing.beds ?? ""),
    baths: stat(listing.baths ?? ""),
    sqft: stat(listing.sqft ?? ""),
    source,
    // Blank cells are dropped rather than passed through as empty <img> src
    // values — the fulfillment route treats "fewer than 3" as not renderable.
    photos: [listing.hero_photo, listing.photo_2, listing.photo_3]
      .map((url) => (url ?? "").trim())
      .filter(Boolean),
    description: (listing.description ?? "").trim(),
    url_path: (listing.url_path ?? "").trim(),
    zip: (listing.zip ?? "").trim(),
    propertyType: (listing.property_type ?? "").trim(),
    lotSize: (listing.lot_size ?? "").trim(),
    photo2Type: (listing.photo_2_type ?? "").trim(),
    photo3Type: (listing.photo_3_type ?? "").trim(),
    soldPrice: source === "sold" ? formatPrice(sold.sold_price ?? "") : "",
    soldDate: source === "sold" ? (sold.sold_date ?? "").trim() : "",
  };
}

export async function searchListings(
  source: ListingSource,
  query: string,
  limit = 10,
): Promise<ListingOption[]> {
  if (source === "none") return [];

  const rows: (Listing | SoldListing)[] =
    source === "sold" ? await getSoldListings() : await getActiveListings();
  const term = normalize(query);

  const candidates = rows
    .map((listing) => {
      const address = normalize(listing.address ?? "");
      const city = normalize(listing.city ?? "");
      const full = `${address} ${city} ${listing.zip ?? ""} ${listing.mls_id}`;

      if (!term) return { listing, score: 3 };
      if (address.startsWith(term)) return { listing, score: 0 };
      if (listing.mls_id.startsWith(term)) return { listing, score: 1 };
      if (address.includes(term) || city.startsWith(term)) {
        return { listing, score: 2 };
      }
      if (normalize(full).includes(term)) return { listing, score: 3 };
      return null;
    })
    .filter(
      (entry): entry is { listing: Listing | SoldListing; score: number } =>
        entry !== null,
    )
    .sort(
      (a, b) =>
        a.score - b.score ||
        (a.listing.address ?? "").localeCompare(b.listing.address ?? ""),
    )
    .slice(0, limit);

  return candidates.map(({ listing }) =>
    toOption(listing, source === "sold" ? "sold" : "active"),
  );
}

/** Confirms an MLS ID really exists in the table this service draws from. */
export async function findListing(
  source: ListingSource,
  mlsId: string,
): Promise<ListingOption | null> {
  if (source === "none") return null;
  const target = mlsId.trim();
  if (!target) return null;

  if (source === "sold") {
    const rows = await getSoldListings();
    const match = rows.find((row) => row.mls_id === target);
    return match ? toOption(match, "sold") : null;
  }

  const rows = await getActiveListings();
  const match = rows.find((row) => row.mls_id === target);
  return match ? toOption(match, "active") : null;
}

/**
 * The whole row, not the trimmed ListingOption the request form uses.
 *
 * /l/[mls] is a public advertisement, so it needs what the form does not:
 * the current status, the photos, the listing agent, and the synced_at stamp
 * that says how recently we confirmed any of it was still true.
 *
 * Active is checked first: a listing that is somehow in both tabs is still
 * on the market, and showing it as sold would be the worse error.
 */
export type PublicListing =
  | { source: "active"; record: Listing }
  | { source: "sold"; record: SoldListing };

export async function findPublicListing(
  mlsId: string,
): Promise<PublicListing | null> {
  const target = mlsId.trim();
  if (!target) return null;

  const active = (await getActiveListings()).find((row) => row.mls_id === target);
  if (active) return { source: "active", record: active };

  const sold = (await getSoldListings()).find((row) => row.mls_id === target);
  if (sold) return { source: "sold", record: sold };

  return null;
}

/* ------------------------------------------------------------------ */
/* Requests                                                           */
/* ------------------------------------------------------------------ */

export type NewRequest = {
  service: string;
  listing_mls_id: string;
  listing_address: string;
  agent_name: string;
  agent_email: string;
  extra_fields: Record<string, string>;
  template_variant: string;
};

/**
 * Work out what the Requests header row should be, given what's already there.
 *
 * Rows are written positionally, so a sheet predating a column would lose that
 * column's value silently: values:append does write the cell, but
 * rowsToObjects keys off the header row and skips any column whose header is
 * blank — the value goes in and never comes back out. So reconcile by NAME
 * against the sheet's actual row 1 rather than trusting a column count.
 *
 * Existing headers are never reordered or overwritten: columns added by hand
 * survive, and the row we build follows the sheet's order, not ours. Pure so
 * it can be tested directly — fixture mode can't reproduce a stale header.
 */
export function reconcileHeaders(
  existingRaw: string[],
  canonical: string[],
): { headers: string[]; needsWrite: boolean } {
  const existing = existingRaw.map((name) => name.trim());

  // Trailing blanks read back as empty strings; drop them so a new column
  // lands in the first genuinely free cell.
  while (existing.length > 0 && existing[existing.length - 1] === "") {
    existing.pop();
  }

  if (existing.length === 0) {
    return { headers: [...canonical], needsWrite: true };
  }

  const missing = canonical.filter((column) => !existing.includes(column));
  if (missing.length === 0) {
    return { headers: existing, needsWrite: false };
  }

  return { headers: [...existing, ...missing], needsWrite: true };
}

const headerCache = new Map<string, string[]>();

/**
 * The tab's real column order, reconciled against the schema once per server
 * instance. Any tab that gained columns after its sheet was created goes
 * through here — Requests for template_variant, Listings/SoldListings for the
 * sweeper's photo and remarks columns.
 */
export async function getTabHeaders(tab: string): Promise<string[]> {
  const cached = headerCache.get(tab);
  if (cached) return cached;

  const { headers, needsWrite } = reconcileHeaders(
    await readHeaderRow(tab),
    HEADERS[tab] ?? [],
  );

  if (needsWrite && headers.length > 0) {
    await writeRange(`${tab}!A1:${columnLetter(headers.length)}1`, [headers]);
  }

  headerCache.set(tab, headers);
  return headers;
}

async function getRequestHeaders(): Promise<string[]> {
  return getTabHeaders(TABS.requests);
}

export async function createRequest(
  input: NewRequest,
): Promise<MarketingRequest> {
  const record: MarketingRequest = {
    request_id: generateRequestId(),
    submitted_at: new Date().toISOString(),
    service: input.service,
    listing_mls_id: input.listing_mls_id,
    listing_address: input.listing_address,
    agent_name: input.agent_name,
    agent_email: input.agent_email,
    extra_fields:
      Object.keys(input.extra_fields).length > 0
        ? JSON.stringify(input.extra_fields)
        : "",
    status: "pending",
    output_url: "",
    notes: "",
    template_variant: input.template_variant,
  };

  const headers = await getRequestHeaders();
  const row = headers.map(
    (column) => (record as unknown as Record<string, string>)[column] ?? "",
  );
  await appendRow(TABS.requests, row);

  return record;
}

/**
 * Read one request. Deliberately uncached — the whole point of the status page
 * is to reflect what the fulfillment worker just wrote.
 */
export async function getRequest(
  requestId: string,
): Promise<MarketingRequest | null> {
  const records = rowsToObjects(await readTab(TABS.requests));
  const match = records.find(
    (record) =>
      (record.request_id ?? "").toUpperCase() === requestId.toUpperCase(),
  );
  if (!match) return null;

  const status = match.status as RequestStatus;
  return {
    request_id: match.request_id,
    submitted_at: match.submitted_at ?? "",
    service: match.service ?? "",
    listing_mls_id: match.listing_mls_id ?? "",
    listing_address: match.listing_address ?? "",
    agent_name: match.agent_name ?? "",
    agent_email: match.agent_email ?? "",
    extra_fields: match.extra_fields ?? "",
    status: REQUEST_STATUSES.includes(status) ? status : "pending",
    output_url: match.output_url ?? "",
    notes: match.notes ?? "",
    // Rows written before this column existed read back blank; callers fall
    // back to the registry default rather than showing nothing.
    template_variant: match.template_variant ?? "",
  };
}
