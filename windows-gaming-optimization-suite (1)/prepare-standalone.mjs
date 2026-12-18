import { cp, mkdir, access } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const staticSource = path.join(root, ".next", "static");
const staticTarget = path.join(standalone, ".next", "static");

await mkdir(path.dirname(staticTarget), { recursive: true });
await cp(staticSource, staticTarget, { recursive: true, force: true });

const publicSource = path.join(root, "public");
try {
  await access(publicSource);
  await cp(publicSource, path.join(standalone, "public"), { recursive: true, force: true });
} catch {}

// Next's output-file-tracing emits this versioned PGlite runtime path. Ensure
// the exact traced directory exists in the standalone bundle before packaging.
const pgliteSource = path.join(root, "node_modules", "@electric-sql", "pglite");
const pgliteTarget = path.join(
  standalone,
  ".next",
  "node_modules",
  "@electric-sql",
  "pglite-7966c14983af6418",
);
await mkdir(path.dirname(pgliteTarget), { recursive: true });
await cp(pgliteSource, pgliteTarget, { recursive: true, force: true });

console.log("Prepared standalone Next.js server and embedded database runtime for Windows desktop packaging.");
