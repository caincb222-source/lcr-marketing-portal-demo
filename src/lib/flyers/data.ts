import "server-only";
import type { FlyerAgent, FlyerData, IconLabel } from "@/lib/flyers/types";
import { isLandListing } from "@/lib/flyers/photo-rule";

/**
 * Turns a hydrated request into the shape the layouts consume.
 *
 * The governing rule is that nothing on a flyer may be invented. Every string
 * here is either copied from the sheet, derived arithmetically from it, or a
 * fixed service label ("JUST LISTED"). Where the approved reference used
 * property-specific flavour text it had been written by hand for one listing
 * ("NEWER CONSTRUCTION"); generating that automatically would mean asserting
 * facts about a house nobody checked, so those slots fall back to the service
 * label instead.
 */

export type FlyerSource = {
  service_id: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  /** Formatted list price, e.g. "$249,000". May be blank. */
  price: string;
  /** Formatted sold price for just_sold. May be blank. */
  soldPrice: string;
  /** e.g. "2026-07-01". May be blank. */
  soldDate: string;
  beds: string;
  baths: string;
  sqft: string;
  /** MLS remarks. May be blank. */
  description: string;
  photos: string[];
  agentName: string;
  agentPhone: string;
  agentEmail: string;
  agentHeadshotUrl: string;
  /** Agent-typed, printed verbatim. open_house and open_house_recap. */
  eventDatetime: string;
  /** Raw lot size from the sheet, in acres. May be blank. */
  lotSize: string;
  /** MLS property type, e.g. "Single Family Residence" or "Land". */
  propertyType: string;
};

/**
 * Acreage label, e.g. "12.5 ACRES". Blank when the sheet has no lot size —
 * a land flyer with an invented acreage would be worse than one without.
 */
function acreage(value: string, upper: boolean): string {
  const amount = num(value);
  if (amount === null) return "";
  const rounded = Math.round(amount * 100) / 100;
  const unit = rounded === 1 ? "Acre" : "Acres";
  const label = `${rounded.toLocaleString("en-US")} ${unit}`;
  return upper ? label.toUpperCase() : label;
}

const BROKER_NAME = "Leslie Cain";
const BROKERAGE = "Leslie Cain Realty";

/** -1 and 0 are Lofty's "not applicable" markers for land and commercial. */
function stat(value: string): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  const amount = Number(trimmed);
  if (Number.isNaN(amount)) return trimmed;
  return amount > 0 ? trimmed : "";
}

function num(value: string): number | null {
  const cleaned = stat(value);
  if (!cleaned) return null;
  const amount = Number(cleaned);
  return Number.isNaN(amount) ? null : amount;
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "LCR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Role line. Leslie is the broker; nobody else gets a title we'd be inventing,
 * so they carry the brokerage name instead. This mirrors the standing rule
 * that only Leslie Cain is ever labelled "Broker".
 */
export function buildAgent(source: FlyerSource): FlyerAgent {
  const isBroker =
    source.agentName.trim().toLowerCase() === BROKER_NAME.toLowerCase();

  const headshot = source.agentHeadshotUrl.trim();

  return {
    name: source.agentName,
    title: isBroker ? "BROKER" : BROKERAGE.toUpperCase(),
    titlePretty: isBroker ? "Broker" : BROKERAGE,
    phone: source.agentPhone,
    email: source.agentEmail,
    // Absent headshot falls through to the initials circle rather than
    // rendering an empty ring.
    headshot: headshot || undefined,
    initials: initialsFor(source.agentName),
  };
}

function statRow(source: FlyerSource): IconLabel[] {
  const rows: IconLabel[] = [];
  const beds = num(source.beds);
  const baths = num(source.baths);
  const sqft = num(source.sqft);

  if (beds !== null) rows.push(["bed", `${beds} BEDROOM`]);
  if (baths !== null) rows.push(["bath", `${baths} BATHROOM`]);
  if (sqft !== null) {
    rows.push(["home", `${sqft.toLocaleString("en-US")} SQFT`]);
  }

  // Raw land has no beds, baths or finished square feet, and an empty stat
  // bar reads as a broken flyer. Fall back to what a lot actually has.
  if (rows.length === 0) {
    const acres = acreage(source.lotSize, true);
    if (acres) rows.push(["tree", acres]);
    if (source.propertyType.trim()) {
      rows.push(["home", source.propertyType.trim().toUpperCase()]);
    }
    rows.push(["key", `${source.city.toUpperCase()}, ${source.state.toUpperCase()}`]);
  }
  return rows;
}

function bedBathChips(source: FlyerSource): IconLabel[] {
  const chips: IconLabel[] = [];
  const beds = num(source.beds);
  const baths = num(source.baths);
  const sqft = num(source.sqft);

  if (beds !== null) chips.push(["bed", `${beds} Bedroom${beds === 1 ? "" : "s"}`]);
  if (baths !== null) {
    chips.push(["bath", `${baths} Bathroom${baths === 1 ? "" : "s"}`]);
  }
  if (sqft !== null) chips.push(["home", `${sqft.toLocaleString("en-US")} sq ft`]);

  if (chips.length === 0) {
    const acres = acreage(source.lotSize, false);
    if (acres) chips.push(["tree", acres]);
    if (source.propertyType.trim()) {
      chips.push(["home", source.propertyType.trim()]);
    }
  }
  return chips;
}

/** Factual bullet list — only things the sheet actually knows. */
function detailBullets(source: FlyerSource, lead: string): string[] {
  const bullets: string[] = [lead];

  const beds = num(source.beds);
  const baths = num(source.baths);
  const sqft = num(source.sqft);

  const bedBath = [
    beds !== null ? `${beds} Bedroom${beds === 1 ? "" : "s"}` : "",
    baths !== null ? `${baths} Full Bathroom${baths === 1 ? "" : "s"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (bedBath) bullets.push(bedBath);

  if (sqft !== null) bullets.push(`${sqft.toLocaleString("en-US")} Square Feet`);

  const acres = acreage(source.lotSize, false);
  if (acres) bullets.push(acres);
  if (!bedBath && sqft === null && source.propertyType.trim()) {
    bullets.push(source.propertyType.trim());
  }

  bullets.push(`${source.city}, ${source.state}`);
  bullets.push(BROKERAGE);
  bullets.push(`Call ${source.agentPhone}`);

  return bullets.filter(Boolean).slice(0, 6);
}

function soldMonth(value: string): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed
    .toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    })
    .toUpperCase();
}

type ServiceShape = Pick<
  FlyerData,
  | "script"
  | "h1"
  | "badge"
  | "badge_sub"
  | "v2_price"
  | "v2_price_sub"
  | "banner_right"
  | "overlay"
  | "chips"
  | "details"
  | "h3"
>;

function shapeFor(source: FlyerSource): ServiceShape {
  const price = source.price || "";
  const sold = source.soldPrice || price;
  const month = soldMonth(source.soldDate);
  const chips = bedBathChips(source);

  switch (source.service_id) {
    case "just_sold": {
      const soldLabel = month ? `SOLD · ${month}` : "SOLD";
      return {
        script: ["Just", "SOLD"],
        h1: ["JUST", "SOLD"],
        badge: "SOLD",
        v2_price: soldLabel,
        banner_right: soldLabel,
        overlay: "SOLD",
        h3: "ANOTHER ONE SOLD",
        chips: ([["key", month ? `Sold · ${soldMonthPretty(month)}` : "Just Sold"], ...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, sold ? `Sold at ${sold}` : "Sold"),
      };
    }
    case "under_contract":
      return {
        script: ["Under", "CONTRACT"],
        h1: ["UNDER", "CONTRACT"],
        badge: price,
        v2_price: price,
        banner_right: "UNDER CONTRACT",
        overlay: "UNDER CONTRACT",
        chips: ([["key", "Under Contract"], ...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, price ? `Listed at ${price}` : "Under Contract"),
      };
    case "price_drop":
      return {
        script: ["Price", "IMPROVED"],
        h1: ["PRICE", "IMPROVED"],
        badge: price,
        v2_price: price,
        banner_right: price ? `NOW ${price}` : "NEW PRICE",
        overlay: "NEW PRICE",
        chips: ([["tag", price ? `Now ${price}` : "New Price"], ...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, price ? `Now ${price}` : "New Price"),
      };
    case "open_house":
      return {
        script: ["Open", "HOUSE"],
        h1: ["OPEN", "HOUSE"],
        badge: price,
        v2_price: price,
        banner_right: source.eventDatetime || "OPEN HOUSE",
        overlay: "OPEN HOUSE",
        // The date already has a home: the dedicated event band on v1 and v2,
        // and the first detail bullet on v3. A cal chip here printed it twice.
        chips: ([...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(
          source,
          source.eventDatetime || "Open House",
        ),
      };
    case "coming_soon":
      // Not on the market yet. The copy never says "for sale" and never
      // invites an offer - this only goes out once a listing agreement is
      // signed, and the seed description says so.
      return {
        script: ["Coming", "SOON"],
        h1: ["COMING", "SOON"],
        badge: price || "COMING SOON",
        v2_price: price || "COMING SOON",
        banner_right: "COMING SOON",
        overlay: "COMING SOON",
        chips: ([["tag", "Coming Soon"], ...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, price ? `Will be offered at ${price}` : "Coming Soon"),
      };
    case "back_on_market":
      return {
        script: ["Back on", "MARKET"],
        h1: ["BACK ON", "MARKET"],
        badge: price,
        v2_price: price,
        banner_right: "BACK ON MARKET",
        overlay: "BACK ON MARKET",
        chips: ([["tag", "Back on Market"], ...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, price ? `Offered at ${price}` : "Back on Market"),
      };
    case "just_leased":
      // Deliberately no figure. Rent is not ours to publish, and "LEASED" is
      // the whole message anyway.
      return {
        script: ["Just", "LEASED"],
        h1: ["JUST", "LEASED"],
        badge: "LEASED",
        v2_price: "LEASED",
        banner_right: "LEASED",
        overlay: "LEASED",
        h3: "ANOTHER ONE LEASED",
        chips: ([["key", "Just Leased"], ...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, "Leased"),
      };
    case "open_house_recap":
      // Sent after the fact, so the date is past tense and there is no
      // invitation to an event that already happened.
      return {
        script: ["Thank", "YOU"],
        h1: ["THANK", "YOU"],
        badge: price,
        v2_price: price,
        banner_right: source.eventDatetime || "THANK YOU FOR COMING",
        overlay: "THANK YOU FOR COMING",
        h3: "THANK YOU FOR COMING",
        // Same as open_house: the event band and the v3 bullets carry the date.
        chips: ([...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, source.eventDatetime || "Open House Recap"),
      };
    case "land_acreage": {
      // No beds, no baths, no square feet — the acreage and the location are
      // the whole pitch. Never says "buildable" or anything about use: that
      // depends on zoning, septic and utilities nobody has verified here.
      const acres = acreage(source.lotSize, true);
      const lead = acres || (isLandListing(source.propertyType) ? "LAND" : "LOT");
      return {
        script: ["Land", "FOR SALE"],
        h1: ["LAND", "FOR SALE"],
        badge: price,
        v2_price: price,
        banner_right: acres || price,
        overlay: lead,
        h3: "ABOUT THIS LAND",
        chips: ([...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, price ? `Offered at ${price}` : lead),
      };
    }
    case "new_listing":
    default:
      return {
        script: ["Just", "LISTED"],
        h1: ["JUST", "LISTED"],
        badge: price,
        v2_price: price,
        banner_right: price,
        overlay: "JUST LISTED",
        chips: ([["tag", price ? `Offered at ${price}` : "Just Listed"], ...chips] as IconLabel[]).slice(0, 4),
        details: detailBullets(source, price ? `Offered at ${price}` : "Just Listed"),
      };
  }
}

function soldMonthPretty(upper: string): string {
  return upper
    .toLowerCase()
    .replace(/\b[a-z]/g, (character) => character.toUpperCase());
}

/**
 * Fallback body copy when the sheet has no MLS remarks.
 *
 * Deliberately says nothing about the house beyond the numbers already on the
 * flyer — an empty paragraph looks broken, and an invented one is worse.
 */
function fallbackDescription(source: FlyerSource): string {
  const beds = num(source.beds);
  const baths = num(source.baths);
  const sqft = num(source.sqft);

  const facts = [
    beds !== null ? `${beds} bedroom${beds === 1 ? "" : "s"}` : "",
    baths !== null ? `${baths} bath${baths === 1 ? "" : "s"}` : "",
    sqft !== null ? `${sqft.toLocaleString("en-US")} square feet` : "",
  ].filter(Boolean);

  if (facts.length === 0) {
    const acres = acreage(source.lotSize, false);
    if (acres) facts.push(acres);
    if (source.propertyType.trim()) facts.push(source.propertyType.trim().toLowerCase());
  }

  const opener = facts.length
    ? `${source.address} in ${source.city}, ${source.state} — ${facts.join(", ")}.`
    : `${source.address} in ${source.city}, ${source.state}.`;

  return `${opener} Contact ${source.agentName} at ${source.agentPhone} for full details, disclosures and a private showing.`;
}

export function buildFlyerData(source: FlyerSource): FlyerData {
  if (source.photos.length < 3) {
    throw new Error(
      `Cannot build a flyer for ${source.service_id}: 3 photos required, got ${source.photos.length}`,
    );
  }

  const shape = shapeFor(source);
  const zip = source.zip ? ` ${source.zip}` : "";

  return {
    addr: source.address,
    csz: `${source.city}, ${source.state}${zip}`.trim(),
    city: source.city,
    photos: [source.photos[0], source.photos[1], source.photos[2]],
    agent: buildAgent(source),
    desc: source.description.trim() || fallbackDescription(source),
    stats: statRow(source),
    // Printed exactly as the agent typed it — never reformatted or parsed.
    event:
      (source.service_id === "open_house" ||
        source.service_id === "open_house_recap") &&
      source.eventDatetime
        ? source.eventDatetime
        : undefined,
    ...shape,
  };
}
