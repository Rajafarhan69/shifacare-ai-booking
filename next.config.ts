import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM files; keep it out of the bundler so it loads at runtime (local dev / no DATABASE_URL).
  serverExternalPackages: ["@electric-sql/pglite", "msedge-tts"],
};

export default nextConfig;
