/**
 * Request IDs are generated app-side because Google Sheets has no autonumber
 * and a read-then-increment would race under concurrent submissions.
 *
 * Format: LCR-<8 chars>. Time-ordered prefix so IDs sort roughly by age in the
 * sheet, plus randomness so two agents submitting in the same millisecond
 * cannot collide. Unambiguous alphabet (no I/O/0/1) — agents read these aloud
 * to Bob over the phone.
 */
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function encode(value: number, length: number): string {
  let out = "";
  let remaining = value;
  for (let i = 0; i < length; i += 1) {
    out = ALPHABET[remaining % ALPHABET.length] + out;
    remaining = Math.floor(remaining / ALPHABET.length);
  }
  return out;
}

export function generateRequestId(): string {
  // Seconds since 2026-01-01, base32 — 5 chars covers ~34 years.
  const epoch = Date.UTC(2026, 0, 1);
  const seconds = Math.max(0, Math.floor((Date.now() - epoch) / 1000));

  const random = new Uint8Array(3);
  crypto.getRandomValues(random);
  const randomValue =
    (random[0] << 16) | (random[1] << 8) | random[2];

  return `LCR-${encode(seconds, 5)}${encode(randomValue, 3)}`;
}

const REQUEST_ID_PATTERN = /^LCR-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;

export function isValidRequestId(value: string): boolean {
  return REQUEST_ID_PATTERN.test(value.trim().toUpperCase());
}

export function normalizeRequestId(value: string): string {
  return value.trim().toUpperCase();
}
