import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite uses its own WASM runtime and filesystem persistence. Keep it
  // external to Next's server bundle so Node can load it correctly.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
