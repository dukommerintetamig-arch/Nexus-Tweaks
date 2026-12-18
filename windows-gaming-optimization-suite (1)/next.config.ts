import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  output: "standalone",
  // PGlite loads its WASM runtime and support files at runtime. Include the
  // complete package in the standalone trace so electron-builder can package it.
  outputFileTracingIncludes: {
    "/*": ["./node_modules/@electric-sql/pglite/**/*"],
  },
};

export default nextConfig;
