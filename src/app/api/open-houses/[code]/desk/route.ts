import { NextResponse } from "next/server";
import { findOpenHouse, isSignInOpen, visitsFor } from "@/lib/openhouse/data";
import { deskTokenValid, DeskSecretMissingError } from "@/lib/openhouse/desk";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };

function csvCell(value: string): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The guest list.
 *
 * Everyone who walked through the house has the sign-in code, so the code alone
 * cannot be what unlocks everybody else's name and phone number. The desk token
 * is derived from the code but never shown on the sign-in page, so it is the
 * one thing the hosting agent has and the visitors do not.
 *
 * `?format=csv` returns the same rows as a file, in the shape a lead import
 * wants. That is the Lofty handoff, and it is deliberately a copy: the sheet
 * row stays the original, so "whose lead was that?" has an answer that does not
 * depend on another platform's records.
 */
export async function GET(request: Request, { params }: Params) {
  const { code } = await params;
  const url = new URL(request.url);
  const offered = url.searchParams.get("desk") ?? "";

  try {
    if (!deskTokenValid(code, offered)) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const house = await findOpenHouse(code);
    if (!house) return NextResponse.json({ error: "Not found." }, { status: 404 });

    const visits = await visitsFor(house.code);

    if (url.searchParams.get("format") === "csv") {
      const header = [
        "First Name",
        "Last Name",
        "Email",
        "Phone",
        "Source",
        "Signed In",
        "Property",
        "Working With Agent",
        "Timeframe",
        "Opted In",
        "Host Agent",
      ];
      const rows = visits.map((visit) => {
        const parts = visit.visitor_name.trim().split(/\s+/);
        const first = parts.shift() ?? "";
        const last = parts.join(" ");
        return [
          first,
          last,
          visit.email,
          visit.phone,
          `Open House - ${house.address}`,
          visit.signed_in_at,
          `${house.address}${house.city ? `, ${house.city}` : ""}`,
          visit.has_agent === "yes" ? `yes${visit.their_agent ? ` (${visit.their_agent})` : ""}` : "no",
          visit.timeframe,
          visit.consent ? "yes" : "no",
          visit.host_agent,
        ];
      });

      const csv = [header, ...rows]
        .map((row) => row.map(csvCell).join(","))
        .join("\r\n");

      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="open-house-${house.code}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      open_house: { ...house, open: isSignInOpen(house) },
      visits,
    });
  } catch (caught) {
    if (caught instanceof DeskSecretMissingError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Reading an open house failed:", caught);
    return NextResponse.json({ error: "Could not load that." }, { status: 500 });
  }
}
