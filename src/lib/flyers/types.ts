/**
 * The contract between the sheet and the flyer layouts.
 *
 * These field names mirror the approved `gen.js` reference exactly — the
 * layouts were signed off as-is, so the data shape they consume is treated as
 * fixed. Anything that needed renaming is renamed in the mapping layer
 * (data.ts), never inside a layout.
 */

/** Icon keys available to stat rows and chips. Must exist in ICONS. */
export type IconKey =
  | "bed"
  | "bath"
  | "home"
  | "tree"
  | "tag"
  | "cal"
  | "key"
  | "phone"
  | "mail"
  | "globe";

/** [icon key, label] — rendered as an icon beside text. */
export type IconLabel = [IconKey, string];

export type FlyerAgent = {
  name: string;
  /** Uppercase role line. Leslie Cain is BROKER; everyone else is the brokerage. */
  title: string;
  /** Title-case form of the same role, used where the layout wants mixed case. */
  titlePretty: string;
  phone: string;
  email: string;
  /** Absolute URL or data URI. Omit to fall back to the initials circle. */
  headshot?: string;
  /** Shown in the circle when there is no headshot. */
  initials: string;
};

export type FlyerData = {
  /** Street line, e.g. "9165 Stonecreek Dr". */
  addr: string;
  /** "Tyler, TX 75703" */
  csz: string;
  /** "Tyler" — used for the v3 "IN TYLER, TEXAS" line. */
  city: string;

  /** Exactly three image URLs. The renderer refuses to run without them. */
  photos: [string, string, string];

  agent: FlyerAgent;

  /** MLS remarks / body copy. */
  desc: string;

  /** v1 hero badge, e.g. "$475,000" or "SOLD". */
  badge: string;
  /** v1 struck-through former price, e.g. "WAS $485,000". */
  badge_sub?: string;

  /** v2 price line. */
  v2_price: string;
  /** v2 struck-through former price. */
  v2_price_sub?: string;

  /** v3 right-hand banner text. */
  banner_right: string;
  /** v3 hero overlay caption. */
  overlay: string;

  /** v1 script + serif pair, e.g. ["Just", "LISTED"]. */
  script: [string, string];
  /** v2/v3 headline pair, e.g. ["JUST", "LISTED"]. */
  h1: [string, string];

  /**
   * Optional event line (open_house only). Printed EXACTLY as the agent
   * submitted it — never reformatted, never parsed into a date.
   */
  event?: string;

  /** v1 bottom stat bar. */
  stats: IconLabel[];
  /** v2 chip row. */
  chips: IconLabel[];
  /** v3 listing-details bullets; first three go left, the rest right. */
  details: string[];

  /** v1 details heading override, e.g. "ANOTHER ONE SOLD". */
  h3?: string;
};

export type FlyerVariant = "v1" | "v2" | "v3";
