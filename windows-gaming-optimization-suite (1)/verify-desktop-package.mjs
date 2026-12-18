import { access } from "node:fs/promises";
import path from "node:path";

const appDir = path.join(process.cwd(), "dist", "win-unpacked", "resources", "app");
const required = [
  "server.js",
  "node_modules/next/package.json",
  "node_modules/next/dist/server/next.js",
  "node_modules/react/package.json",
  "node_modules/react-dom/package.json",
  "node_modules/@electric-sql/pglite/package.json",
];

for (const item of required) {
  try {
    await access(path.join(appDir, item));
  } catch {
    console.error(`Desktop package is incomplete: missing resources/app/${item}`);
    process.exit(1);
  }
}

console.log("Verified packaged Electron app contains server.js, Next.js, React, React DOM, and PGlite.");
