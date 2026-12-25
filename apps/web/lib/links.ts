const TESTNET = "https://stellar.expert/explorer/testnet";

export const testnetTx = (hash: string) => `${TESTNET}/tx/${hash}`;
export const testnetContract = (id: string) => `${TESTNET}/contract/${id}`;

export const mainnetContract = (id: string) => `https://stellar.expert/explorer/public/contract/${id}`;
export const MAINNET_VERSIONS = "https://docs.blend.capital/mainnet-deployments";

export const PRICING_REPORT = "https://blog.redstone.finance/2026/08/26/from-issuance-to-markets-pricing-rwas-on-stellar/";

export const GITHUB = "https://github.com/Cage4D/Keel";
export const ETHERFUSE = "https://api.etherfuse.com/lookup/bonds/cost/USTRY";
export const REKT = "https://rekt.news/yieldblox-rekt";
export const BLOCKSEC =
  "https://blocksec.com/blog/yieldblox-dao-incident-on-stellar-oracle-misconfiguration-enabled-a-10m-drain";
export const ATTACK_TRADE =
  "https://stellar.expert/explorer/public/tx/60fe039e96e88402d175c8de68e80651874ab125880dd384a1636914ba95bef1";
