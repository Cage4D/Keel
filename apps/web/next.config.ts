import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  headers: async () => [{
    source: "/(.*)",
    headers: [
      // Nobody else's page may show ours in a frame.
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ],
  }],
  experimental: { agentUpgrade: false },
  transpilePackages: ["@keel/shared"],
  serverExternalPackages: ["@stellar/stellar-sdk", "@blend-capital/blend-sdk"],
  // The API reads config/ and data/ from the repo root.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  turbopack: { root: path.join(import.meta.dirname, "../..") },
};

export default config;
