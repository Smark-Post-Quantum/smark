// Copies the SMARK site (../frontend) into public/site so Next serves it. frontend/ stays the one place to edit the site.
// The old standalone admin (frontend/admin) is skipped: /admin is the Next page now.
import { cpSync, rmSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "frontend"), dst = join(here, "..", "public", "site");
if (!existsSync(src)) { console.error("no ../frontend folder"); process.exit(1); }
rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, { recursive: true, filter: (p) => !(basename(p) === "admin" && dirname(p) === src) });
console.log("site: frontend/ -> public/site/");
