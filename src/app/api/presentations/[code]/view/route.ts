import { NextResponse } from "next/server";
import { findPresentation, recordView } from "@/lib/presentations/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };

/**
 * The seller opened it.
 *
 * Public, because the person opening it is the seller and they have not signed
 * in to anything. It writes a timestamp against a code and nothing else — no
 * address, no browser, no location. An agent walking into an appointment
 * benefits enormously from knowing it was read twice on Sunday night; nobody
 * benefits from knowing where the reader was sitting, and collecting that from
 * a consumer who has not hired us would be indefensible.
 *
 * Always answers 204, including for a code that does not exist. There is
 * nothing here worth telling a caller, and a 404 would turn this into a way to
 * test which links are real.
 */
export async function POST(_request: Request, { params }: Params) {
  const { code } = await params;
  try {
    const found = await findPresentation(code);
    if (found) await recordView(found.code);
  } catch (caught) {
    // A page that failed to record a view has still been read. Never let this
    // surface to the seller.
    console.error("Recording a presentation view failed:", caught);
  }
  return new NextResponse(null, { status: 204 });
}
