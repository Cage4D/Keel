import { z } from "zod";

const time = z.string().datetime();

export const Decision = z.enum(["ACCEPTED", "REFUSED"]);
export type Decision = z.infer<typeof Decision>;

export const Refusal = z.enum([
  "ABOVE_BAND", "BELOW_BAND", "MARKET_STALE", "NAV_STALE",
  "NOT_ENOUGH_FRESH", "SOURCES_DISAGREE", "UNKNOWN_ASSET",
]);
export type Refusal = z.infer<typeof Refusal>;

export const KeelVerdict = z.object({
  decision: Decision,
  priceUsd: z.string().nullable(),
  marketUsd: z.string().nullable(),
  navUsd: z.string().nullable(),
  gapPct: z.number().nullable(),
  refusal: Refusal.nullable(),
  summary: z.string(),
});
export type KeelVerdict = z.infer<typeof KeelVerdict>;

export const LiveView = z.object({
  market: z.object({
    priceUsd: z.string().nullable(),
    tradedAt: time.nullable(),
    ageSecs: z.number().nullable(),
    source: z.string(),
    sourceUrl: z.string().url(),
    ok: z.boolean(),
  }),
  nav: z.object({
    navUsd: z.string(),
    sourceTime: time,
    fetchedAt: time,
    ageSecs: z.number(),
    bodySha256: z.string(),
    sourceUrl: z.string().url(),
    onchainTx: z.string().nullable(),
    ok: z.boolean(),
  }).nullable(),
  /** Null when an input or the contract couldn't be read. */
  verdict: KeelVerdict.nullable(),
  bandPct: z.number(),
  /** True when any part is older than it should be. */
  stale: z.boolean(),
});
export type LiveView = z.infer<typeof LiveView>;

export const ReplayPoint = z.object({
  at: time,
  tradeId: z.string(),
  marketUsd: z.string(),
  navUsd: z.string(),
  quoteUsd: z.string(),
  decision: Decision,
  refusal: Refusal.nullable(),
  gapPct: z.number(),
  isAttack: z.boolean(),
});
export type ReplayPoint = z.infer<typeof ReplayPoint>;

/** What the attacker did after the fake trade. */
export const ReplayEvent = z.object({ at: time, label: z.string(), txHash: z.string(), url: z.string().url() });
export type ReplayEvent = z.infer<typeof ReplayEvent>;

const Source = z.object({ label: z.string(), url: z.string().url() });

export const ReplayWindow = z.enum(["night", "30d"]);
export type ReplayWindow = z.infer<typeof ReplayWindow>;

export const ReplaySummary = z.object({
  /** How many of the same trades other limits would have refused. */
  limits: z.array(z.object({ pct: z.number(), refusedNormal: z.number(), refusedAttack: z.number() })),
  /** Trades in the 30 days before 22 February. */
  totalPoints: z.number(),
  refusedNormal: z.number(),
  refusedAttack: z.number(),
  attackAt: time,
  attackMarketUsd: z.string(),
  attackQuoteUsd: z.string(),
  navAtAttack: z.string(),
  navMethod: z.string(),
  bandPct: z.number(),
});
export type ReplaySummary = z.infer<typeof ReplaySummary>;

export const ReplayView = z.object({
  window: ReplayWindow,
  points: z.array(ReplayPoint),
  events: z.array(ReplayEvent),
  summary: ReplaySummary,
  sources: z.array(Source),
});
export type ReplayView = z.infer<typeof ReplayView>;

/** One of the issuer's bonds in a real Blend pool, and what Keel makes of the price that pool uses. */
export const MainnetBond = z.object({
  symbol: z.string(),
  /** The price the pool's own feed gives. Null when it gives none. */
  priceUsd: z.string().nullable(),
  pricedAt: time.nullable(),
  /** What its issuer says it's worth. Null when we couldn't read it. */
  worthUsd: z.string().nullable(),
  worthAt: time.nullable(),
  /** Null when either number is missing or the contract couldn't be asked. */
  verdict: KeelVerdict.nullable(),
});
export type MainnetBond = z.infer<typeof MainnetBond>;

export const MainnetPool = z.object({
  id: z.string(),
  name: z.string(),
  /** Whether it takes new loans now. Null when we couldn't read the pool. */
  open: z.boolean().nullable(),
  bonds: z.array(MainnetBond),
});
export type MainnetPool = z.infer<typeof MainnetPool>;

export const MainnetView = z.object({ pools: z.array(MainnetPool), bandPct: z.number(), readAt: time });
export type MainnetView = z.infer<typeof MainnetView>;

export const NavReading = z.object({
  id: z.string(),
  navUsd: z.string(),
  basisPoints: z.number(),
  sourceTime: time,
  fetchedAt: time,
  bodySha256: z.string(),
  onchainTx: z.string().nullable(),
});
export type NavReading = z.infer<typeof NavReading>;

/** The issuer's exact response, kept as text so it still matches its fingerprint. */
export const RawReading = z.object({ body: z.string(), sha256: z.string() });
export type RawReading = z.infer<typeof RawReading>;

export const PoolState = z.object({
  id: z.string(),
  name: z.string(),
  usesKeel: z.boolean(),
  /** The price this pool can use now. Null when its price source gives none. */
  ustryPriceSeen: z.string().nullable(),
  /** True when the pool is missing the bond's price or USDC's, so nobody can borrow. */
  borrowingPaused: z.boolean(),
  adaCollateral: z.string(),
  /** At the price the pool sees, or at what the bond is worth while paused. */
  adaCollateralValue: z.string(),
  /** In dollars, like Blend's own check. */
  adaBorrowLimit: z.string(),
  adaDebt: z.string(),
  usdcAvailable: z.string(),
});
export type PoolState = z.infer<typeof PoolState>;

export const BORROW_AMOUNT = "1000196.70";
export const ATTACK_PRICE = "107";

export const DemoState = z.object({
  pools: z.tuple([PoolState, PoolState]),
  feedPushed: z.boolean(),
  feedPriceUsd: z.string(),
  navUsd: z.string(),
  activeRunId: z.string().nullable(),
  borrowAmount: z.literal(BORROW_AMOUNT),
});
export type DemoState = z.infer<typeof DemoState>;

export const RunKind = z.enum(["PUSH", "BORROW", "RESET"]);
export type RunKind = z.infer<typeof RunKind>;

export const RunStep = z.object({
  label: z.string(),
  pool: z.string().nullable(),
  txHash: z.string().nullable(),
  ok: z.boolean(),
  error: z.string().nullable(),
  at: time,
});
export type RunStep = z.infer<typeof RunStep>;

export const DemoRun = z.object({
  id: z.string(),
  kind: RunKind,
  status: z.enum(["QUEUED", "RUNNING", "DONE", "FAILED"]),
  steps: z.array(RunStep),
  result: z.unknown().nullable(),
  createdAt: time,
  finishedAt: time.nullable(),
});
export type DemoRun = z.infer<typeof DemoRun>;

export const StartRun = z.object({ kind: z.enum(RunKind.options, "Send PUSH, BORROW or RESET") });

const decimal = z.string('Send the price as text, like "1.0845"')
  .regex(/^\d+(\.\d+)?$/, "Enter a positive number")
  .regex(/^\d+(\.\d{1,14})?$/, "Use up to 14 decimal places")
  .refine((s) => Number(s) > 0 && Number(s) <= 1e9, "Enter a number above 0, up to 1,000,000,000");
const age = z.number("Send the age in whole seconds").int().min(0).max(604_800).default(0);
export const CheckInput = z.object({
  marketUsd: decimal, navUsd: decimal, marketAgeSecs: age, navAgeSecs: age,
});

export const ConfigView = z.object({
  network: z.string(),
  explorerBase: z.string().url(),
  keelId: z.string(),
  keelNavId: z.string(),
  demoFeedId: z.string(),
  pools: z.array(z.object({ id: z.string(), name: z.string(), usesKeel: z.boolean() })),
  assets: z.array(z.object({
    symbol: z.string(), displayName: z.string(), tokenId: z.string(), mode: z.string(),
    rules: z.record(z.string(), z.unknown()),
    sources: z.array(z.object({ label: z.string(), contractId: z.string(), isDemo: z.boolean() })),
  })),
  blend: z.object({ note: z.string(), wasmHashes: z.record(z.string(), z.string()) }),
  etherfuseUrl: z.string().url(),
});
export type ConfigView = z.infer<typeof ConfigView>;

export const HealthView = z.object({
  db: z.boolean(), rpc: z.boolean(), horizon: z.boolean(), navOk: z.boolean(),
  navAgeSecs: z.number().nullable(),
});
export type HealthView = z.infer<typeof HealthView>;

export const ApiError = z.object({
  error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }),
});
export type ApiError = z.infer<typeof ApiError>;
