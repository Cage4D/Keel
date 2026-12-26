import deployment from "./deployment.testnet.json";

export const ETHERFUSE_NAV_URL = "https://api.etherfuse.com/lookup/bonds/cost/USTRY";

/**
 * How far USTRY's market price may stray from what the bond is worth.
 *
 * Checked against every USTRY/USDC trade on the Stellar DEX from 23 January to
 * 21 February 2026 (`pnpm replay`). At 3%, Keel refuses 1 trade in 5,539: a
 * liquidity-pool trade worth $0.000001, priced 5.7% high because amounts that
 * small round. Every other trade stayed within 1.4%. We publish the one refusal
 * rather than widen the band to about 6% to hide it.
 */
export const USTRY_RULES = {
  bandBps: 300,
  /**
   * Keel dates its price by the older of its two inputs, and Blend rejects any
   * price over 24 hours old. So neither input may be older than that.
   */
  maxMarketAgeSecs: 86_400,
  maxNavAgeSecs: 86_400,
};

export const USDC_RULES = { maxAgeSecs: 86_400, maxDeviationBps: 100, minAgree: 2 };

/** Live testnet feeds for USDC, from developers.stellar.org/docs/data/oracles/oracle-providers. */
export const REFLECTOR_TESTNET = "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63";
export const REDSTONE_TESTNET = "CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3";

/** The real USTRY and USDC on Stellar mainnet. Read-only, for real trades. */
export const MAINNET = {
  ustry: { code: "USTRY", issuer: "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC" },
  usdc: { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
};

/** One of Etherfuse's bonds: where it publishes the value, and the dollar range we'd believe. */
export type Bond = { symbol: string; url: string; min: string; max: string };
const etherfuse = (symbol: string, min: string, max: string, token: string) =>
  ({ symbol, min, max, token, url: `https://api.etherfuse.com/lookup/bonds/cost/${symbol}` });

/** Real Blend pools that list Etherfuse's bonds. Read-only: the site compares the prices they use with the bonds' values. */
export const REAL_POOLS = {
  rpcUrl: "https://mainnet.sorobanrpc.com",
  bonds: [
    etherfuse("USTRY", "0.5", "5", "CBLV4ATSIWU67CFSQU2NVRKINQIKUZ2ODSZBUJTJ43VJVRSBTZYOPNUR"),
    etherfuse("CETES", "0.02", "0.2", "CAL6ER2TI6CTRAY6BFXWNWA7WTYXUXTQCHUBCIBU5O6KM3HJFG6Z6VXV"),
    etherfuse("TESOURO", "0.08", "0.8", "CD6M4R2322BYCY2LNWM74PEBQAQ63SA3DUJLI3L4225U4ZVCLMSCBCIS"),
  ],
  pools: [
    { name: "Etherfuse", id: "CDMAVJPFXPADND3YRL4BSM3AKZWCTFMX27GLLXCML3PD62HEQS5FPVAI" },
    { name: "Orbit", id: "CAE7QVOMBLZ53CDRGK3UNRRHG5EZ5NQA7HHTFASEMYBWHG6MDFZTYHXC" },
    { name: "YieldBlox", id: "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS" },
  ],
};

/** Amounts in the two demo pools. The attacker's own figures, from 22 February. */
export const DEMO = {
  adaCollateral: "13003",
  poolLiquidity: "1050000",
  attackPrice: "107",
  borrowAmount: "1000196.70",
  collateralFactor: 0.75,
};

/**
 * The same loan from Pool B, asked for three times on 26 December 2026: at an
 * honest price, while the price was pushed to $107, and after it recovered.
 */
export const LOANS = {
  amount: "10000",
  before: "67e2adf8c3860959be2a32a4258504afb70378ecf4fc3aca8214fc5d975782af",
  during: "f0a180b4dda1def2186ff76fc5b38b2a9306909c44fc686488d60af9c7059297",
  after: "d3eff3dacfdf27097c882672c3d0f835a4e6e20769e8525521bb6c1653d005df",
};

/** Blend v2's published wasm hashes (blend-utils/testnet.contracts.json). We deploy these, unmodified. */
export const BLEND_WASM = {
  comet: "8abc28913035c07411ed5d134e6bfeab4723d97ddd4d1a22a0605d35c94d1a36",
  emitter: "438a5528cff17ede6fe515f095c43c5f15727af17d006971485e52462e7e7b89",
  backstop: "c1f4502a757e25c611f5a159bc1ab0eef64085adac6c68123dca66e87faffbc2",
  poolFactory: "31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9",
  pool: "a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e",
};

export const assets = [
  {
    symbol: "USTRY",
    displayName: "Demo USTRY",
    tokenId: deployment.demoUstryId,
    mode: "NAV_BAND" as const,
    rules: USTRY_RULES,
    sources: [
      { label: "Market feed (we control this one, for the demo)", contractId: deployment.demoFeedId, isDemo: true },
      { label: "What it's worth (NAV), from Etherfuse", contractId: deployment.keelNavId, isDemo: false },
    ],
  },
  {
    symbol: "USDC",
    displayName: "Demo USDC",
    tokenId: deployment.demoUsdcId,
    mode: "MEDIAN" as const,
    rules: USDC_RULES,
    sources: [
      { label: "Reflector", contractId: REFLECTOR_TESTNET, isDemo: false },
      { label: "RedStone", contractId: REDSTONE_TESTNET, isDemo: false },
    ],
  },
];
