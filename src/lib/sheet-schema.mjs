/**
 * Canonical schema for the "LCR Marketing Portal" Google Sheet.
 *
 * This is plain JS on purpose: it is the ONE definition imported by both the
 * Next.js app (src/lib/schema.ts re-exports it with types) and the standalone
 * Node scripts in /scripts. Change a column here and both sides follow.
 *
 * Column order is significant — rows are read and written positionally.
 */

export const TABS = {
  services: "Services",
  listings: "Listings",
  soldListings: "SoldListings",
  agents: "Agents",
  requests: "Requests",
  briefs: "Briefs",
  soldArchive: "SoldArchive",
  /* Everyone who has ever been on the roster, append-only and synced from
     nothing. The Agents tab lists who works here today; attributing a 2025
     closing needs to know who worked here in 2025, and those are not the same
     question. Read by exactly one thing -- the closing-side attribution
     fallback. See market/roster-history.ts. */
  rosterSeen: "RosterSeen",
  /* The three send-plumbing tabs. Mail is the one thing this system does that
     reaches a person who never asked us for anything, so the record of it lives
     in the sheet rather than in the mail provider: Resend keeps 30 days, and an
     opt-out has to be provable years later. */
  suppressions: "Suppressions",
  sendLog: "SendLog",
  sendQueue: "SendQueue",
  /* Who the closing was for. The archive knows the house and the agents; it has
     never known the people. Nothing here is backfilled - it starts the day the
     form goes live and fills forward. */
  clients: "Clients",
  /* Open houses, and who walked through them. The sign-in row is written to
     our own sheet before anything else happens to it - that row, not a
     recollection, is what says whose lead this is. */
  openHouses: "OpenHouses",
  openHouseVisits: "OpenHouseVisits",
  /* The listing presentation an agent shares with a seller, and the record of
     it being opened. Knowing a seller read it twice on Sunday night is the
     single most useful thing an agent can walk into the appointment with. */
  presentations: "Presentations",
  presentationViews: "PresentationViews",
};

export const HEADERS = {
  [TABS.services]: [
    "service_id",
    "display_name",
    "description",
    "category",
    "thumbnail_url",
    "status",
    "sort_order",
    "listing_source",
    "required_fields",
    "canva_template_id",
    "fulfillment_skill",
  ],
  [TABS.listings]: [
    "mls_id",
    "status",
    "address",
    "city",
    "state",
    "zip",
    "list_price",
    "property_type",
    "beds",
    "baths",
    "sqft",
    "agent",
    "days_on_market",
    "list_date",
    "url_path",
    "hero_photo",
    "photo_2",
    "photo_3",
    "description",
    /* Appended after the original set on purpose: rows are read positionally,
       so new columns must ride at the END or every existing sheet shifts. */
    "lot_size",
    "photo_2_type",
    "photo_3_type",
    /* Stamped by the sync route, not by the sweeper. /l/[mls] uses it to
       refuse to show a listing it cannot vouch for: 535.155(d)(14) gives us
       10 days after a listing agreement ends to stop advertising, and a
       feed-driven page only learns the agreement ended when a sweep runs. */
    "synced_at",
  ],
  [TABS.soldListings]: [
    "mls_id",
    "status",
    "address",
    "city",
    "state",
    "zip",
    "list_price",
    "sold_price",
    "sold_date",
    "property_type",
    "beds",
    "baths",
    "sqft",
    "listing_agent",
    "selling_agent",
    "selling_office",
    "list_date",
    "url_path",
    "hero_photo",
    "photo_2",
    "photo_3",
    "description",
    /* Appended after the original set on purpose: rows are read positionally,
       so new columns must ride at the END or every existing sheet shifts. */
    "lot_size",
    "photo_2_type",
    "photo_3_type",
    /* Stamped by the sync route, not by the sweeper. /l/[mls] uses it to
       refuse to show a listing it cannot vouch for: 535.155(d)(14) gives us
       10 days after a listing agreement ends to stop advertising, and a
       feed-driven page only learns the agreement ended when a sweep runs. */
    "synced_at",
    /* Which side of the deal LCR was on: listed | sold | both | unknown.
       Stamped by the sweeper at capture time, deliberately not recomputed.
       stats.mjs falls back to matching agent names against the CURRENT
       roster when this is blank, and that answer changes every time an
       agent leaves - 75 archive rows already belong to departed agents.
       A stamped value is a fact recorded while it was still knowable. */
    "lcr_side",
  ],
  /* The same rows as SoldListings, untrimmed.
     SoldListings is deliberately cut to a recent window so nobody can order a
     "just sold" piece for a two-year-old closing. The market maths needs the
     opposite - two full years - so the archive is a second tab rather than a
     wider window on the first, and widening one never quietly widens what an
     agent can advertise. Same columns, so one toRows() serves both. */
  [TABS.soldArchive]: [
    "mls_id",
    "status",
    "address",
    "city",
    "state",
    "zip",
    "list_price",
    "sold_price",
    "sold_date",
    "property_type",
    "beds",
    "baths",
    "sqft",
    "listing_agent",
    "selling_agent",
    "selling_office",
    "list_date",
    "url_path",
    "hero_photo",
    "photo_2",
    "photo_3",
    "description",
    "lot_size",
    "photo_2_type",
    "photo_3_type",
    "synced_at",
    "lcr_side",
  ],
  [TABS.agents]: [
    "agent_name",
    "email",
    "phone",
    "headshot_url",
    "name_aliases",
    /* Deliberately no "role" column. The sweeper REPLACES this whole tab from
       agents_database.csv on every run, so a permission stored here would be
       wiped overnight with no error anywhere. Roles live in the deployment's
       environment instead - see lib/auth/roles.ts. */
  ],

  /* The roster's memory. Append-only, and never synced from anything -- which
     is exactly what makes it useful, because the sweeper wipes the Agents tab
     on every run and a name that has fallen off it still has to answer for the
     closings it brought. `source` separates names this system saw for itself
     ("roster") from ones entered by hand for agents who left before the tab
     existed ("manual"); only the first kind maintains itself. */
  [TABS.rosterSeen]: [
    "agent_name",
    "name_aliases",
    "first_seen",
    "source",
  ],
  [TABS.requests]: [
    "request_id",
    "submitted_at",
    "service",
    "listing_mls_id",
    "listing_address",
    "agent_name",
    "agent_email",
    "extra_fields",
    "status",
    "output_url",
    "notes",
    "template_variant",
  ],
  /* The written half of a market brief: the narrative Area-Library produced
     for one town in one price band. Deliberately NO market numbers here -
     those are recomputed from SoldListings at request time, so a brief can
     never quietly ship a figure that went stale in a cell. */
  [TABS.briefs]: [
    "brief_id",
    "town",
    "band",
    "band_label",
    "title",
    "subtitle",
    "full_market_md",
    "full_market_as_of",
    "schools_md",
    "practical_md",
    "insight_md",
    "verify_md",
    "footer_md",
    "source_file",
    "generated",
    "status",
  ],
  /* Every address that must never receive relationship mail again.
     Brokerage-wide by design: a seller who opts out is opting out of Leslie
     Cain Realty, not of one agent, and asking them to opt out 47 times is not
     an opt-out. `scope` exists so a narrower rule can be added later without
     moving columns. */
  [TABS.suppressions]: [
    "email",
    "scope",
    "reason",
    "source",
    "created_at",
    "note",
  ],
  /* Every send attempt, including the ones we refused to make. This is the
     proof: it outlives Resend's retention and it records suppressed and capped
     attempts, not just successful ones. */
  [TABS.sendLog]: [
    "sent_at",
    "to",
    "class",
    "template",
    "subject",
    "status",
    "reason",
    "provider_id",
    "reference",
  ],
  /* Mail waiting for a slot. Relationship mail goes through here rather than
     straight out, because the daily ceiling is 100 and a single anniversary
     batch could eat it. Payload is JSON so a template can be corrected after
     something is queued but before it is sent. */
  [TABS.sendQueue]: [
    "queue_id",
    "created_at",
    "send_after",
    "to",
    "class",
    "template",
    "subject",
    "payload",
    "status",
    "attempts",
    "last_error",
    "sent_at",
    /* What this message is about, in a form the scheduler can check before it
       queues anything: `client:<id>:review`, `client:<id>:anniv:<year>`.
       Appended at the END, because rows are read positionally. */
    "reference",
  ],
  /* One row per party we represented in a closing. Address, town and closing
     date are copied in at capture time rather than looked up later: this record
     has to stand on its own years from now, when the archive row may have been
     re-synced and the agent may have left.

     `consent` records that the agent confirmed the client knows Leslie Cain
     Realty will stay in touch. It is the only basis on which any of this
     becomes an email, so it is stored beside the address rather than assumed. */
  [TABS.clients]: [
    "client_id",
    "recorded_at",
    "recorded_by",
    "mls_id",
    "address",
    "city",
    "closed_on",
    "client_name",
    "email",
    "phone",
    "lcr_side",
    "consent",
    "notes",
  ],
  /* One row per open house. The code is what a visitor types into their phone,
     so it is short and drawn from an alphabet with no O/0 or I/1/l in it.

     Address and town are copied off the listing at creation time for the same
     reason they are on a client record: this has to read correctly after the
     listing has left the feed. */
  [TABS.openHouses]: [
    "code",
    "created_at",
    "created_by",
    "mls_id",
    "address",
    "city",
    "held_on",
    "status",
    "notes",
  ],
  /* One row per person who signed in. This is the lead-ownership record, and it
     is written whether or not they opted into anything: knowing who walked
     through our open house is a business record, and emailing them is a
     separate decision recorded in `consent`.

     `has_agent` is stored because it changes what we are allowed to do next. A
     visitor already working with an agent is thanked and left alone. */
  [TABS.presentations]: [
    "code",
    "created_at",
    "created_by",
    "seller_name",
    "address",
    "town",
    "band_label",
    "status",
    "notes",
  ],
  /* One row per opening. Deliberately no IP address and no user agent: the
     agent needs to know THAT the seller read it and when, which is useful, and
     does not need to know where they were sitting, which is surveillance of a
     person who has not hired us yet. */
  [TABS.presentationViews]: [
    "view_id",
    "viewed_at",
    "code",
  ],
  [TABS.openHouseVisits]: [
    "visit_id",
    "signed_in_at",
    "code",
    "mls_id",
    "address",
    "city",
    "host_agent",
    "visitor_name",
    "email",
    "phone",
    "has_agent",
    "their_agent",
    "timeframe",
    "consent",
    "queued",
    "notes",
  ],
};

/**
 * Seed rows for the Services tab.
 *
 * Only open_house is live — its Canva brand template is built and tested.
 * The rest are visible-but-greyed placeholders so the gallery proves the
 * extensibility model on day one. Adding a real template later means editing
 * these cells in the Sheet, not touching this codebase.
 *
 * required_fields is a JSON array of extra questions the form must ask beyond
 * agent name / listing / email. Supported shape:
 *   { name, label, type, required, placeholder, help, options, maxLength }
 *   type: text | textarea | date | datetime-local | select
 */
export const SERVICE_SEED = [
  {
    service_id: "open_house",
    display_name: "Open House Flyer",
    description:
      "A print-ready flyer for this weekend's open house, with your headshot and the listing's photos already in place.",
    category: "flyer",
    thumbnail_url: "/thumbnails/open-house.svg",
    status: "live",
    sort_order: 10,
    listing_source: "active",
    required_fields: JSON.stringify([
      {
        name: "event_datetime",
        label: "Open house date & time",
        type: "text",
        required: true,
        placeholder: "Saturday, Aug 23 · 2–4 PM",
        help: "Type it exactly the way you want it printed on the flyer.",
        maxLength: 80,
      },
    ]),
    canva_template_id: "EAHPAw8yrJ8",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "new_listing",
    display_name: "New Listing Flyer",
    description:
      "Just-listed announcement for a home that's fresh on the market.",
    category: "flyer",
    thumbnail_url: "/thumbnails/new-listing.svg",
    status: "coming_soon",
    sort_order: 20,
    listing_source: "active",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "just_sold",
    display_name: "Just Sold Flyer",
    description: "Celebrate a closing and show the neighborhood what you did.",
    category: "flyer",
    thumbnail_url: "/thumbnails/just-sold.svg",
    status: "coming_soon",
    sort_order: 30,
    listing_source: "sold",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "price_drop",
    display_name: "Price Drop Flyer",
    description:
      "New-price announcement to put a listing back in front of buyers.",
    category: "flyer",
    thumbnail_url: "/thumbnails/price-drop.svg",
    status: "coming_soon",
    sort_order: 40,
    listing_source: "active",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "under_contract",
    display_name: "Under Contract Flyer",
    description:
      "Pending announcement for a home that's spoken for but not closed yet.",
    category: "flyer",
    thumbnail_url: "/thumbnails/under-contract.svg",
    status: "coming_soon",
    sort_order: 50,
    listing_source: "active",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "coming_soon",
    display_name: "Coming Soon Flyer",
    description:
      "Build interest before a listing goes active. Only for homes already under a signed listing agreement.",
    category: "flyer",
    thumbnail_url: "/thumbnails/coming-soon.svg",
    status: "live",
    sort_order: 15,
    listing_source: "active",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "back_on_market",
    display_name: "Back on Market Flyer",
    description: "A second first impression for a listing whose contract fell through.",
    category: "flyer",
    thumbnail_url: "/thumbnails/back-on-market.svg",
    status: "live",
    sort_order: 45,
    listing_source: "active",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "just_leased",
    display_name: "Just Leased Flyer",
    description: "Closes out a rental. Shows LEASED rather than a rent figure.",
    category: "flyer",
    thumbnail_url: "/thumbnails/just-leased.svg",
    status: "live",
    sort_order: 35,
    listing_source: "active",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "open_house_recap",
    display_name: "Open House Recap",
    description: "A thank-you to everyone who walked through, and a nudge to whoever did not.",
    category: "flyer",
    thumbnail_url: "/thumbnails/open-house-recap.svg",
    status: "live",
    sort_order: 12,
    listing_source: "active",
    required_fields: JSON.stringify([
      {
        name: "event_datetime",
        label: "Which open house was it?",
        type: "text",
        required: true,
        placeholder: "Saturday, Aug 23 · 2–4 PM",
        help: "Type it exactly the way you want it printed on the flyer.",
        maxLength: 80,
      },
    ]),
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "land_acreage",
    display_name: "Land & Acreage Flyer",
    description:
      "For raw land and lots — acreage and location instead of beds and baths.",
    category: "flyer",
    thumbnail_url: "/thumbnails/land-acreage.svg",
    status: "live",
    sort_order: 60,
    listing_source: "active",
    required_fields: "",
    canva_template_id: "",
    fulfillment_skill: "lcr-canva-filler",
  },
  {
    service_id: "brief_maker",
    display_name: "Area Market Brief",
    description:
      "A lead-facing brief on one town and price range: what the full market looks like, what Leslie Cain Realty itself closed there, schools, taxes, commute.",
    category: "data",
    thumbnail_url: "",
    status: "live",
    sort_order: 70,
    /* No listing behind it - this is the Data Tools half of the gallery. The
       worker's photo gate is skipped for exactly this reason. */
    listing_source: "none",
    /* options are filled in at render time from the Briefs tab, so adding a
       brief row is all it takes to offer a new town or band. */
    required_fields: JSON.stringify([
      {
        name: "brief",
        label: "Town and price range",
        type: "select",
        required: true,
        help: "Combinations that are not listed do not have a written brief behind them yet.",
      },
    ]),
    canva_template_id: "",
    fulfillment_skill: "",
  },
  {
    service_id: "pre_listing_packet",
    display_name: "Pre-Listing Packet",
    description:
      "A six-page packet to leave with a seller: what happens after they sign, the exact marketing every LCR listing gets, real closing numbers for their town and price range, what to do before photos, and the questions to ask any agent they interview.",
    category: "listing",
    thumbnail_url: "",
    status: "live",
    sort_order: 80,
    /* No listing behind it - the seller's town and price range is the whole
       input, so the worker's photo gate is skipped the same way it is for
       brief_maker. */
    listing_source: "none",
    /* town options come from the closings archive at render time and band
       options from the shared band table, so neither is typed into the sheet
       and the picker can never offer a market we have nothing to show for. */
    required_fields: JSON.stringify([
      {
        name: "seller_name",
        label: "Seller name",
        type: "text",
        required: true,
        placeholder: "The Hendersons",
        help: "Printed on the cover. Use it exactly as you want it to read.",
        maxLength: 60,
      },
      {
        name: "property_address",
        label: "Property address",
        type: "text",
        required: true,
        placeholder: "412 County Road 2196, Lindale",
        help: "Identifies the packet. It is not used to value the home.",
        maxLength: 90,
      },
      {
        name: "town",
        label: "Town",
        type: "select",
        required: true,
        help: "Towns that are not listed do not have enough closings behind them yet.",
      },
      {
        name: "price_band",
        label: "Price range",
        type: "select",
        required: true,
        help: "The range you expect the home to list in.",
      },
    ]),
    canva_template_id: "",
    fulfillment_skill: "",
  },
  {
    service_id: "area_guide",
    display_name: "Area Guide",
    description:
      "One town rather than one price range: the full-market picture across every zip the town's briefs cover, what Leslie Cain Realty itself closed there, schools, utilities, taxes and commute.",
    category: "data",
    thumbnail_url: "",
    status: "live",
    sort_order: 72,
    /* No listing behind it, same as the brief - the town plus the archive is
       the whole input, so the worker's photo gate is skipped. */
    listing_source: "none",
    /* Towns come from the Briefs tab at render time. A guide is that tab's
       town-level sections folded together, so a town with no written brief
       has nothing to put in one and must not appear in the picker. */
    required_fields: JSON.stringify([
      {
        name: "town",
        label: "Town",
        type: "select",
        required: true,
        help: "Towns that are not listed do not have a written brief behind them yet.",
      },
    ]),
    canva_template_id: "",
    fulfillment_skill: "",
  },
  {
    service_id: "relocation_guide",
    display_name: "Relocation Guide",
    description:
      "For someone moving into the area who has not settled on a town yet: every town Leslie Cain Realty works, side by side on our own closings, then the one they asked about in full.",
    category: "data",
    thumbnail_url: "",
    status: "live",
    sort_order: 74,
    listing_source: "none",
    /* Same picker as the area guide, and the same reason for it. */
    required_fields: JSON.stringify([
      {
        name: "town",
        label: "Which town are they looking at?",
        type: "select",
        required: true,
        help: "The guide compares every town we work, then covers this one in full.",
      },
    ]),
    canva_template_id: "",
    fulfillment_skill: "",
  },
  {
    service_id: "cost_to_own",
    display_name: "Cost to Own",
    description:
      "What a house would actually cost per month. Principal and interest computed exactly from the buyer's own rate; taxes, insurance and dues either carried through as supplied or left blank with the public source named. Nothing on it is estimated.",
    category: "data",
    thumbnail_url: "",
    status: "live",
    sort_order: 76,
    /* No listing behind it. A buyer runs this on a house nobody has offered on
       yet, on a price they are turning over, and on the same house twice at two
       different down payments — none of which is a listing in our sheet. */
    listing_source: "none",
    /* Three of these are required and the tool refuses to render without them:
       price, rate and term. There is deliberately no default rate anywhere in
       this codebase. The rest are blanks the worksheet prints as blanks, with
       the appraisal district and the lender named as where they come from. */
    required_fields: JSON.stringify([
      {
        name: "town",
        label: "Town",
        type: "select",
        required: true,
        help: "Sets which taxing entities and appraisal district the worksheet names.",
      },
      {
        name: "address",
        label: "Address, or a short label",
        type: "text",
        required: false,
        placeholder: "412 County Road 2196, Lindale",
        help: "Optional. It titles the worksheet and never enters the math.",
        maxLength: 90,
      },
      {
        name: "price",
        label: "Purchase price",
        type: "number",
        required: true,
        placeholder: "$285,000",
      },
      {
        name: "down_payment",
        label: "Down payment",
        type: "number",
        required: true,
        placeholder: "$57,000",
        help: "In dollars, not percent. Under 20% the worksheet adds a mortgage-insurance line.",
      },
      {
        name: "rate_percent",
        label: "Interest rate",
        type: "number",
        required: true,
        placeholder: "6.5",
        help: "From the buyer's lender. Leslie Cain Realty does not quote rates, and there is no default — without this there is no worksheet.",
      },
      {
        name: "term_years",
        label: "Loan term, in years",
        type: "number",
        required: true,
        placeholder: "30",
      },
      {
        name: "tax_rate_percent",
        label: "Combined tax rate",
        type: "number",
        required: false,
        placeholder: "2.1",
        help: "Optional, per $100 of assessed value with every entity added. Leave it blank and the worksheet prints the entities and the public lookup instead of a number.",
      },
      {
        name: "insurance_annual",
        label: "Homeowner's insurance, per year",
        type: "number",
        required: false,
        placeholder: "$2,400",
        help: "Optional, and only ever from an actual quote.",
      },
      {
        name: "hoa_monthly",
        label: "HOA or club dues, per month",
        type: "number",
        required: false,
        help: "Optional. Hideaway's mandatory club dues belong here.",
      },
      {
        name: "mortgage_insurance_monthly",
        label: "Mortgage insurance, per month",
        type: "number",
        required: false,
        help: "Optional, off the lender's Loan Estimate. Only asked for under 20% down.",
      },
    ]),
    canva_template_id: "",
    fulfillment_skill: "",
  },
];

/** Turn a seed object into a positional row matching HEADERS[Services]. */
export function serviceSeedToRow(seed) {
  return HEADERS[TABS.services].map((column) => {
    const value = seed[column];
    return value === undefined || value === null ? "" : String(value);
  });
}
