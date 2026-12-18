import { cp, mkdir, access } from "node:fs/promises";
import path from "node:path";
const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const staticSource = path.join(root, ".next", "static");
const staticTarget = path.join(standalone, ".next", "static");
await mkdir(path.dirname(staticTarget), { recursive: true });
await cp(staticSource, staticTarget, { recursive: true, force: true });
const publicSource = path.join(root, "public");
try { await access(publicSource); await cp(publicSource, path.join(standalone, "public"), { recursive: true, force: true }); } catch {}
console.log("Prepared standalone Next.js server for Windows desktop packaging.");
