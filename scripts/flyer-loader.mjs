/**
 * Node ESM resolve hook so QA scripts can import the app's TypeScript modules
 * directly (Node 22+ strips types natively).
 *
 * Handles the two things plain Node can't: the "@/" path alias, and the
 * "server-only" guard package, which throws outside a React Server Component
 * bundle and has no meaning in a script.
 */
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = pathToFileURL(path.join(ROOT, "scripts", "empty-stub.mjs")).href;

function withExtension(basePath) {
  for (const candidate of [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mjs`,
    `${basePath}.js`,
    path.join(basePath, "index.ts"),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function resolve(specifier, context, next) {
  if (specifier === "server-only") {
    return { url: STUB, shortCircuit: true, format: "module" };
  }

  if (specifier.startsWith("@/")) {
    const resolved = withExtension(path.join(ROOT, "src", specifier.slice(2)));
    if (resolved) {
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
  }

  // Relative imports inside those TS files also arrive extensionless.
  if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const resolved = withExtension(path.resolve(parentDir, specifier));
    if (resolved) {
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
  }

  return next(specifier, context);
}
