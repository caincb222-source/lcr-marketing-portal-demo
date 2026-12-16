import "server-only";

/**
 * Tiny in-memory TTL cache.
 *
 * The Sheets API is slow enough (a few hundred ms, and SoldListings is >1,100
 * rows) that hitting it on every typeahead keystroke would be miserable on a
 * phone. Reference data changes at most once a day via the listing sweep, so a
 * few minutes of staleness costs nothing.
 *
 * This is per-lambda-instance, not global. That is fine for reads. Anything
 * that must be exact — a request's live status — bypasses the cache.
 */

type Entry<T> = { value: T; expiresAt: number };

const store = new Map<string, Entry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export const DEFAULT_TTL_MS = 5 * 60 * 1000;

export async function cached<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) return hit.value as T;

  // Collapse concurrent misses so one cold page load makes one API call.
  const pending = inFlight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = load()
    .then((value) => {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise as Promise<T>;
}

export function invalidate(key: string): void {
  store.delete(key);
}
