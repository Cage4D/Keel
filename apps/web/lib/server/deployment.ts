import file from "../../../../config/deployment.testnet.json";

const env = process.env;

/** Public contract and account IDs. The committed file is the default; env vars override it. */
export const deployment = {
  ...file,
  keelId: env.KEEL_ID || file.keelId,
  keelNavId: env.KEEL_NAV_ID || file.keelNavId,
  demoFeedId: env.DEMO_FEED_ID || file.demoFeedId,
  poolAId: env.POOL_A_ID || file.poolAId,
  poolBId: env.POOL_B_ID || file.poolBId,
  demoUstryId: env.DEMO_USTRY_ID || file.demoUstryId,
  demoUsdcId: env.DEMO_USDC_ID || file.demoUsdcId,
};

export const POOLS = [
  { key: "A", id: deployment.poolAId, name: "Pool A: market price", usesKeel: false },
  { key: "B", id: deployment.poolBId, name: "Pool B: Keel", usesKeel: true },
] as const;
