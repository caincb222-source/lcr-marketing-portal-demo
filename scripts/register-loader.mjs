/** Registers the alias/type-stripping resolve hook for QA scripts. */
import { register } from "node:module";
import { pathToFileURL } from "node:url";

register("./flyer-loader.mjs", pathToFileURL(import.meta.filename));
