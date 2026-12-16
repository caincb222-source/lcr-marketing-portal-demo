import "server-only";
import { getBriefs, type BriefRow } from "@/lib/briefs/data";

/**
 * The buyer's cost-to-own worksheet.
 *
 * This tool is different in kind from every other data tool in the portal,
 * and the difference is the whole design. A market brief, an area guide and a
 * pre-listing packet all answer a question Leslie Cain Realty's own records
 * can answer. This one cannot be answered that way: the brokerage holds no
 * interest rates, no insurance quotes, no appraised values and no millage
 * rates, and it is not licensed to produce any of them.
 *
 * So the worksheet never estimates. Every line on it is exactly one of three
 * things, and it says on its face which:
 *
 *   computed   -- arithmetic on figures the agent typed in. Principal and
 *                 interest is the amortization formula and nothing else.
 *   supplied   -- a figure the agent typed, carried through unchanged.
 *   unsupplied -- a line we were not given and will not guess. It prints as a
 *                 blank with the reason, and the total says it is partial.
 *
 * There is no default interest rate, no assumed tax rate, no typical
 * insurance premium anywhere in this file. A missing rate throws; it does not
 * fall back. That is the same contract `buildAreaGuide` keeps, for the same
 * reason: a plausible number nobody can source is worse than no number.
 *
 * The taxing entities come out of the town's own brief verbatim -- the
 * `**Taxes:**` bullet of `practical_md`, which already names the county, the
 * ISD, the city and the appraisal district, and links the public lookup. That
 * text was written and reviewed once; this file quotes it rather than keeping
 * a second copy that would drift.
 */

/** Where a line on the worksheet came from. */
export type Provenance = "computed" | "supplied" | "unsupplied";

export type CostLine = {
  /** What the reader sees in the left column. */
  label: string;
  /** Dollars per month, or null when we were not given what it needs. */
  monthly: number | null;
  provenance: Provenance;
  /** Why this line is what it is. Printed under the label, always. */
  note: string;
};

/** What the agent filled in. Strings, because the sheet stores strings. */
export type CostRequest = {
  town: string;
  /** Optional. Identifies the worksheet; never used in the arithmetic. */
  address: string;
  price: string;
  downPayment: string;
  ratePercent: string;
  termYears: string;
  taxRatePercent: string;
  insuranceAnnual: string;
  hoaMonthly: string;
  mortgageInsuranceMonthly: string;
};

/** The same figures, parsed and checked. */
export type CostInputs = {
  town: string;
  address: string;
  price: number;
  downPayment: number;
  downPaymentPercent: number;
  loanAmount: number;
  ratePercent: number;
  termYears: number;
  taxRatePercent: number | null;
  insuranceAnnual: number | null;
  hoaMonthly: number | null;
  mortgageInsuranceMonthly: number | null;
};

export type CostSheet = {
  inputs: CostInputs;
  lines: CostLine[];
  /** Sum of the lines we have. Null only if principal and interest is null,
      which cannot happen -- the parse throws first. */
  total: number;
  /** True when at least one line was not supplied, so the total is a floor. */
  partial: boolean;
  /** The town's `**Taxes:**` bullet, verbatim markdown, or "" if absent. */
  taxingEntitiesMd: string;
  generatedOn: string;
};

/** Longest term any common program runs, used only as a sanity bound. */
export const MAX_TERM_YEARS = 40;

/** Above this the figure is almost certainly a typo rather than a rate. */
export const MAX_RATE_PERCENT = 25;

/** Below this a down payment usually carries a mortgage-insurance premium. */
export const MI_THRESHOLD_PERCENT = 20;

export class CostInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CostInputError";
  }
}

/**
 * Read one money-ish field.
 *
 * Agents type "$285,000" and "6.5%" because that is how the number is written
 * everywhere else in their day. Stripping the ornament is not leniency about
 * what counts as a number -- anything left over that is not a plain decimal
 * still fails.
 */
export function parseNumber(raw: string, label: string): number | null {
  const stripped = String(raw ?? "").replace(/[$%\s]/g, "");
  if (stripped === "") return null;

  /* Commas are only ever removed when they group thousands properly. Half the
     world writes 6.5 as "6,5", and a blanket comma strip turns that into 65 --
     a rate ten times too high that renders as a perfectly plausible page. */
  const grouped = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(stripped);
  const cleaned = grouped ? stripped.replace(/,/g, "") : stripped;

  if (!/^-?\d*\.?\d+$/.test(cleaned)) {
    throw new CostInputError(`${label} is not a number: "${raw}".`);
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) {
    throw new CostInputError(`${label} is not a number: "${raw}".`);
  }
  return value;
}

function required(raw: string, label: string): number {
  const value = parseNumber(raw, label);
  if (value === null) {
    throw new CostInputError(`${label} is required. There is no default for it.`);
  }
  return value;
}

/**
 * Check the request and turn it into numbers.
 *
 * Every branch here throws rather than substituting, including the ones where
 * a substitution would be easy and would look fine on the page.
 */
export function parseInputs(request: CostRequest): CostInputs {
  const town = String(request.town ?? "").trim();
  if (!town) throw new CostInputError("A town is required.");

  const price = required(request.price, "Purchase price");
  if (price <= 0) {
    throw new CostInputError(`Purchase price must be above zero, not ${price}.`);
  }

  const downPayment = required(request.downPayment, "Down payment");
  if (downPayment < 0) {
    throw new CostInputError(`Down payment cannot be negative, got ${downPayment}.`);
  }
  if (downPayment >= price) {
    throw new CostInputError(
      `Down payment ${downPayment} is not less than the price ${price}; there is no loan to amortize.`,
    );
  }

  const ratePercent = required(request.ratePercent, "Interest rate");
  if (ratePercent < 0 || ratePercent > MAX_RATE_PERCENT) {
    throw new CostInputError(
      `Interest rate ${ratePercent}% is outside 0-${MAX_RATE_PERCENT}%. Leslie Cain Realty does not quote rates, so this has to come from the buyer's lender.`,
    );
  }

  const termYears = required(request.termYears, "Loan term");
  if (!Number.isInteger(termYears) || termYears < 1 || termYears > MAX_TERM_YEARS) {
    throw new CostInputError(
      `Loan term ${termYears} is not a whole number of years between 1 and ${MAX_TERM_YEARS}.`,
    );
  }

  const taxRatePercent = parseNumber(request.taxRatePercent, "Tax rate");
  if (taxRatePercent !== null && (taxRatePercent < 0 || taxRatePercent > 10)) {
    throw new CostInputError(
      `Combined tax rate ${taxRatePercent}% is outside 0-10%. Texas rates are per $100 of assessed value; 2.1 rather than 2100.`,
    );
  }

  const insuranceAnnual = parseNumber(request.insuranceAnnual, "Insurance");
  if (insuranceAnnual !== null && insuranceAnnual < 0) {
    throw new CostInputError("Insurance cannot be negative.");
  }

  const hoaMonthly = parseNumber(request.hoaMonthly, "HOA or club dues");
  if (hoaMonthly !== null && hoaMonthly < 0) {
    throw new CostInputError("HOA or club dues cannot be negative.");
  }

  const mortgageInsuranceMonthly = parseNumber(
    request.mortgageInsuranceMonthly,
    "Mortgage insurance",
  );
  if (mortgageInsuranceMonthly !== null && mortgageInsuranceMonthly < 0) {
    throw new CostInputError("Mortgage insurance cannot be negative.");
  }

  return {
    town,
    address: String(request.address ?? "").trim(),
    price,
    downPayment,
    downPaymentPercent: (downPayment / price) * 100,
    loanAmount: price - downPayment,
    ratePercent,
    termYears,
    taxRatePercent,
    insuranceAnnual,
    hoaMonthly,
    mortgageInsuranceMonthly,
  };
}

/**
 * The amortized payment. This is the one figure on the worksheet that is a
 * fact about the inputs rather than a report of them.
 *
 * The zero-rate branch is not a curiosity: seller financing and family notes
 * at 0% do turn up, and `i / (1 - (1+i)^-n)` is 0/0 there.
 */
export function amortizedPayment(
  principal: number,
  annualRatePercent: number,
  termYears: number,
): number {
  const n = Math.round(termYears * 12);
  if (n <= 0) {
    throw new CostInputError("A loan term of zero months has no payment.");
  }
  const i = annualRatePercent / 100 / 12;
  if (i === 0) return principal / n;
  return (principal * i) / (1 - Math.pow(1 + i, -n));
}

/**
 * The stack of lines, in the order a buyer meets them.
 *
 * Mortgage insurance appears only when the down payment is under the
 * threshold. Above it the line would be a distraction; below it, leaving it
 * out would understate the payment, which is the failure mode that matters.
 */
export function costLines(inputs: CostInputs): CostLine[] {
  const lines: CostLine[] = [
    {
      label: "Principal and interest",
      monthly: amortizedPayment(inputs.loanAmount, inputs.ratePercent, inputs.termYears),
      provenance: "computed",
      note: `A ${formatMoney(inputs.loanAmount)} loan at ${trim(inputs.ratePercent)}% over ${inputs.termYears} years. The rate came from you or the buyer's lender; Leslie Cain Realty does not quote rates.`,
    },
  ];

  lines.push(
    inputs.taxRatePercent === null
      ? {
          label: "Property taxes",
          monthly: null,
          provenance: "unsupplied",
          note: "Not supplied. The taxing entities for this town and the appraisal district that values the home are named on the next page — the current rates are published there.",
        }
      : {
          label: "Property taxes",
          monthly: (inputs.price * (inputs.taxRatePercent / 100)) / 12,
          provenance: "computed",
          note: `The ${trim(inputs.taxRatePercent)}% combined rate you supplied, applied to the purchase price. The appraisal district — not the sale — sets the assessed value, and any exemption the buyer qualifies for lowers it, so the real bill will differ.`,
        },
  );

  lines.push(
    inputs.insuranceAnnual === null
      ? {
          label: "Homeowner's insurance",
          monthly: null,
          provenance: "unsupplied",
          note: "Not supplied. This is a quote from an insurer, and it turns on the roof, the wiring, the claims history and the buyer's own record — nobody can estimate it from the price.",
        }
      : {
          label: "Homeowner's insurance",
          monthly: inputs.insuranceAnnual / 12,
          provenance: "supplied",
          note: `The ${formatMoney(inputs.insuranceAnnual)} annual premium you supplied, divided by twelve.`,
        },
  );

  if (inputs.hoaMonthly !== null) {
    lines.push({
      label: "HOA or club dues",
      monthly: inputs.hoaMonthly,
      provenance: "supplied",
      note: "As you supplied it. Dues are set by the association and can change by a vote of the members.",
    });
  }

  if (inputs.downPaymentPercent < MI_THRESHOLD_PERCENT) {
    lines.push(
      inputs.mortgageInsuranceMonthly === null
        ? {
            label: "Mortgage insurance",
            monthly: null,
            provenance: "unsupplied",
            note: `The down payment is ${trim(inputs.downPaymentPercent)}% of the price, under ${MI_THRESHOLD_PERCENT}%. Many loan programs add a mortgage-insurance premium at that level; the lender's Loan Estimate states whether this one does and what it costs.`,
          }
        : {
            label: "Mortgage insurance",
            monthly: inputs.mortgageInsuranceMonthly,
            provenance: "supplied",
            note: "As the lender quoted it to you.",
          },
    );
  }

  return lines;
}

/** What we can add up, and whether anything is missing from the sum. */
export function totalOf(lines: CostLine[]): { total: number; partial: boolean } {
  let total = 0;
  let partial = false;
  for (const line of lines) {
    if (line.monthly === null) partial = true;
    else total += line.monthly;
  }
  return { total, partial };
}

/**
 * The `**Taxes:**` bullet from the town's brief, verbatim.
 *
 * A bullet runs until the next one starts, so the continuation line carrying
 * the appraisal-district links comes with it. Returning "" rather than
 * throwing is deliberate: a town whose brief happens not to break out taxes
 * still deserves a worksheet, and the page has wording for the empty case.
 */
export function taxBulletOf(practicalMd: string): string {
  const lines = String(practicalMd ?? "").split("\n");
  const start = lines.findIndex((line) => /^\s*-\s+\*\*Tax/i.test(line));
  if (start === -1) return "";

  const out = [lines[start]];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s*-\s+\*\*/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join("\n").trimEnd();
}

/* The town picker is filled from `guideTowns` rather than from a second list
   built here. Same towns, same reason: the taxing entities are quoted out of a
   written brief, so a town without one has nothing to put on page two. One
   list means the guides and this worksheet can never come to offer different
   towns. */

function briefsFor(town: string, briefs: BriefRow[]): BriefRow[] {
  const wanted = town.trim().toLowerCase();
  return briefs.filter((brief) => brief.town.trim().toLowerCase() === wanted);
}

export async function buildCostSheet(request: CostRequest): Promise<CostSheet> {
  const inputs = parseInputs(request);

  const rows = briefsFor(inputs.town, await getBriefs());
  if (rows.length === 0) {
    throw new CostInputError(
      `No written brief for ${inputs.town}, so there is nothing to name the taxing entities with.`,
    );
  }

  const lines = costLines(inputs);
  const { total, partial } = totalOf(lines);

  return {
    inputs,
    lines,
    total,
    partial,
    taxingEntitiesMd: taxBulletOf(rows[0].practical_md),
    generatedOn: new Date().toISOString().slice(0, 10),
  };
}

/** "$1,842". Rounded, because a worksheet to the cent implies a precision the
    inputs do not have. */
export function formatMoney(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

/** "6.5" not "6.50", "2.13" not "2.130000000000001". */
export function trim(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}
