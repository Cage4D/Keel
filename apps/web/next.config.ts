import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: ["@keel/shared"],
  serverExternalPackages: ["@stellar/stellar-sdk", "@blend-capital/blend-sdk"],
  // The API reads config/ and data/ from the repo root.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  turbopack: { root: path.join(import.meta.dirname, "../..") },
};

export default config;
