/**
 * Types mirroring the tabs in the "LCR Marketing Portal" Google Sheet.
 * Column order here MUST match SHEET_SCHEMA in src/lib/schema.ts — that file
 * is what both the setup script and the runtime reader/writer agree on.
 */

export type ServiceStatus = "live" | "coming_soon" | "hidden";

/** Which listing table the request form searches for this service. */
export type ListingSource = "active" | "sold" | "none";

export type RequestStatus =
  | "pending"
  | "processing"
  /** Rendered and emailed to the marketing desk; waiting on Bob's click. */
  | "awaiting_approval"
  | "complete"
  | "failed";

export const REQUEST_STATUSES: RequestStatus[] = [
  "pending",
  "processing",
  "awaiting_approval",
  "complete",
  "failed",
];

/** One extra question a service needs from the agent beyond name/listing/email. */
export type ExtraField = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "date" | "datetime-local" | "select" | "number";
  required?: boolean;
  placeholder?: string;
  help?: string;
  /** Only used when type === "select". */
  options?: string[];
  maxLength?: number;
};

export type Service = {
  service_id: string;
  display_name: string;
  description: string;
  category: string;
  thumbnail_url: string;
  status: ServiceStatus;
  sort_order: number;
  listing_source: ListingSource;
  /** Parsed from the required_fields JSON column. Empty array when blank/invalid. */
  required_fields: ExtraField[];
  canva_template_id: string;
  fulfillment_skill: string;
};

export type Agent = {
  agent_name: string;
  email: string;
  phone: string;
  headshot_url: string;
  /** Comma-separated in the sheet, split on read. */
  name_aliases: string[];
};

export type Listing = {
  mls_id: string;
  status: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  list_price: string;
  property_type: string;
  beds: string;
  baths: string;
  sqft: string;
  agent: string;
  days_on_market: string;
  list_date: string;
  url_path: string;
  /** Populated by the sweeper, not by the CSV migration. May be blank. */
  hero_photo: string;
  photo_2: string;
  photo_3: string;
  /** MLS public remarks. May be blank. */
  description: string;
  /** Lot size in acres. Blank on most residential rows. */
  lot_size?: string;
  /** What the sweeper shot in each small slot — see flyers/photo-rule.ts. */
  photo_2_type?: string;
  photo_3_type?: string;
  /** ISO stamp written by the sync route; drives the /l/[mls] freshness gate. */
  synced_at?: string;
};

export type SoldListing = {
  mls_id: string;
  status: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  list_price: string;
  sold_price: string;
  sold_date: string;
  property_type: string;
  beds: string;
  baths: string;
  sqft: string;
  listing_agent: string;
  selling_agent: string;
  selling_office: string;
  list_date: string;
  url_path: string;
  hero_photo: string;
  photo_2: string;
  photo_3: string;
  description: string;
  /** Lot size in acres. Blank on most residential rows. */
  lot_size?: string;
  /** What the sweeper shot in each small slot — see flyers/photo-rule.ts. */
  photo_2_type?: string;
  photo_3_type?: string;
  /** ISO stamp written by the sync route; drives the /l/[mls] freshness gate. */
  synced_at?: string;
};

/** Shape the request form's listing typeahead returns, common to both tables. */
export type ListingOption = {
  mls_id: string;
  address: string;
  city: string;
  state: string;
  price: string;
  beds: string;
  baths: string;
  sqft: string;
  /** "active" or "sold" — tells the fulfillment worker which tab to re-read. */
  source: Exclude<ListingSource, "none">;
  /** Non-empty photo URLs from the sheet, in hero/2/3 order. */
  photos: string[];
  description: string;
  url_path: string;
  zip: string;
  soldPrice: string;
  soldDate: string;
  /** MLS property type — drives the land fallbacks and the photo rule. */
  propertyType: string;
  /** Lot size in acres. Blank on most residential rows. */
  lotSize: string;
  photo2Type: string;
  photo3Type: string;
};

export type MarketingRequest = {
  request_id: string;
  submitted_at: string;
  service: string;
  listing_mls_id: string;
  listing_address: string;
  agent_name: string;
  agent_email: string;
  extra_fields: string;
  status: RequestStatus;
  output_url: string;
  notes: string;
  /** Design variant id from the template registry, e.g. "v1". */
  template_variant: string;
};
