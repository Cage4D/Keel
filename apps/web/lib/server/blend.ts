import { PoolContractV2, PoolV2, RequestType, type Request } from "@blend-capital/blend-sdk";
import { xdr } from "@stellar/stellar-sdk";
import { formatUnits, parseUnits, type PoolState } from "@keel/shared";
import { deployment, POOLS } from "./deployment";
import { lastPrice } from "./keel";
import { PASSPHRASE, RPC_URL, withRetry } from "./stellar";

const TOKEN_DECIMALS = 7;
const FACTOR = 10n ** 7n;
const TOKEN = 10n ** 7n;
const money = (n: bigint) => formatUnits(n, 14);

export type PoolRead = { state: PoolState; debt: bigint };

/** Load a pool and Ada's position in it. `nav` values her collateral while the pool has no price. */
export async function readPool(pool: (typeof POOLS)[number], nav: bigint): Promise<PoolRead> {
  const loaded = await withRetry(() => PoolV2.load({ rpc: RPC_URL, passphrase: PASSPHRASE }, pool.id));
  const oracle = loaded.metadata.oracle;
  const [user, ustry, usdc] = await Promise.all([
    withRetry(() => loaded.loadUser(deployment.ada)),
    lastPrice(oracle, deployment.demoUstryId),
    lastPrice(oracle, deployment.demoUsdcId),
  ]);
  const bond = loaded.reserves.get(deployment.demoUstryId);
  const cash = loaded.reserves.get(deployment.demoUsdcId);
  if (!bond || !cash) throw new Error(`${pool.name} is missing a reserve`);

  const collateral = user.getCollateral(bond);
  const debt = user.getLiabilities(cash);
  const value = (collateral * (ustry?.price ?? nav)) / TOKEN;
  const cashPrice = usdc?.price ?? parseUnits("1");
  // Blend's own rule: collateral × its factor, less the debt, in USDC.
  const power = (value * BigInt(bond.config.c_factor) * BigInt(cash.config.l_factor)) / (FACTOR * FACTOR);
  const limit = (power * TOKEN) / cashPrice - debt;

  return {
    debt,
    state: {
      id: pool.id,
      name: pool.name,
      usesKeel: pool.usesKeel,
      ustryPriceSeen: ustry && money(ustry.price),
      borrowingPaused: !ustry,
      adaCollateral: formatUnits(collateral, TOKEN_DECIMALS),
      adaCollateralValue: money(value),
      adaBorrowLimit: formatUnits(limit > 0n ? limit : 0n, TOKEN_DECIMALS),
      adaDebt: formatUnits(debt, TOKEN_DECIMALS),
      usdcAvailable: formatUnits(cash.totalSupply() - cash.totalLiabilities(), TOKEN_DECIMALS),
    },
  };
}

function submitOp(poolId: string, request: Request) {
  const ada = deployment.ada;
  const op = new PoolContractV2(poolId).submit({ from: ada, spender: ada, to: ada, requests: [request] });
  return xdr.Operation.fromXdr(op, "base64");
}

export const borrowOp = (poolId: string, amount: bigint) =>
  submitOp(poolId, { request_type: RequestType.Borrow, address: deployment.demoUsdcId, amount });

/** Blend refunds anything over the debt, so `amount` can be a little more than owed. */
export const repayOp = (poolId: string, amount: bigint) =>
  submitOp(poolId, { request_type: RequestType.Repay, address: deployment.demoUsdcId, amount });
