/**
 * Run the market-stats module over the sold archive and print exactly what it
 * would publish. This is the check that matters: the aggregation is only
 * trustworthy if you can see, on real rows, which groups cleared the sample
 * gate and how many closings were dropped and why.
 *
 * It prints the seller side and the buyer side apart, and never adds them.
 * `overlap` is the count of deals sitting in both columns because LCR held
 * both sides - the reason the two numbers must not be summed.
 *
 *   node scripts/market-stats-check.mjs <listings_sold.csv> <agents_database.csv>
 */
import { readFileSync } from "node:fs";
import { marketStats, MIN_SAMPLE } from "../src/lib/market/stats.mjs";

/** Minimal CSV reader: quoted fields, doubled quotes, embedded commas/newlines. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (ch !== "\r") field += ch;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

const [soldPath, agentsPath] = process.argv.slice(2);
if (!soldPath || !agentsPath) {
  console.error("usage: market-stats-check.mjs <listings_sold.csv> <agents_database.csv>");
  process.exit(1);
}

const sold = parseCsv(readFileSync(soldPath, "utf8"));
const agents = parseCsv(readFileSync(agentsPath, "utf8"));
const money = (v) => (v === null ? "-" : "$" + Math.round(v).toLocaleString("en-US"));

function printSide(name, report) {
  const o = report.overall;
  console.log(`\n--- ${name} ---`);
  console.log(`  overall ${o.count} closings   median ${money(o.medianSoldPrice)}` +
    `   ${money(o.medianPricePerSqft)}/sqft (from ${o.pricePerSqftSample} with sqft)`);
  if (report.reported.length === 0) {
    console.log("    (no group cleared the sample gate)");
  }
  for (const g of report.reported) {
    console.log(
      "    " + g.label.padEnd(26) +
      String(g.count).padStart(4) + "  " +
      money(g.medianSoldPrice).padStart(11) + "  " +
      money(g.medianPricePerSqft).padStart(6) + "/sqft" +
      (g.pricePerSqftSample < g.count ? `  (from ${g.pricePerSqftSample})` : ""),
    );
  }
  const w = report.withheld;
  console.log(`    withheld: ${w.length} group(s) under ${MIN_SAMPLE} closings` +
    (w.length ? " - " + w.slice(0, 10).map((g) => `${g.label}:${g.count}`).join(", ") +
      (w.length > 10 ? ", ..." : "") : ""));
}

for (const groupBy of ["city", "priceBand", "cityAndBand"]) {
  const out = marketStats(sold, agents, { groupBy });
  console.log("\n" + "#".repeat(72));
  console.log(`groupBy: ${out.groupBy}   window: ${out.windowMonths} months   min sample: ${MIN_SAMPLE}`);
  console.log("#".repeat(72));

  printSide("SELLER SIDE (LCR represented the seller)", out.sellerSide);
  printSide("BUYER SIDE (LCR represented the buyer)", out.buyerSide);

  console.log(`\n  overlap: ${out.overlap} deal(s) counted in BOTH columns - do not add the two`);
  console.log(`  excluded: outside window ${out.excluded.outsideWindow}` +
    `   unattributed ${out.excluded.unattributed}` +
    `   implausible price ${out.excluded.implausiblePrice}`);
}
