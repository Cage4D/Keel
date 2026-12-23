/**
 * Set up the two Blend v2 pools: same reserves, same money, different price source.
 *
 * Opening a pool needs about 170,000 BLND in Blend's backstop. The official
 * testnet backstop only takes Blend's own test tokens, which we can't issue, so
 * this creates a separate Blend v2 deployment from the wasm already on testnet,
 * by the hashes Blend publishes. The code is Blend's, unmodified. Safe to rerun.
 */
import {
  BackstopContractV2, EmitterContract, PoolContractV2, PoolFactoryContractV2, RequestType, type ReserveConfigV2,
} from "@blend-capital/blend-sdk";
import { Asset, Operation, rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { parseUnits } from "@keel/shared";
import { contractIdFor, createOp, loadDeployment, newSalt, saveDeployment } from "./lib";

const { addr, bytes, callOp, i128, keypair, PASSPHRASE, send, server, sym, vec } =
  await import("../apps/web/lib/server/stellar");
const { BLEND_WASM, DEMO } = await import("../config/assets");

const admin = keypair("DEMO_ADMIN_SECRET");
const ada = keypair("ADA_SECRET");
const me = admin.publicKey();
const units = (n: string) => parseUnits(n, 7);
const op = (b64: string) => xdr.Operation.fromXdr(b64, "base64");
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, val]) => new xdr.ScMapEntry({ key: sym(k), val })));

// 1. Blend itself.
if (!loadDeployment().backstopId) {
  const { blndId, demoUsdcId } = loadDeployment();
  const [cometSalt, emitterSalt, backstopSalt, factorySalt] = [newSalt(), newSalt(), newSalt(), newSalt()];
  const id = (salt: Buffer) => contractIdFor(me, salt, PASSPHRASE);
  const [cometId, emitterId, backstopId, poolFactoryId] =
    [id(cometSalt), id(emitterSalt), id(backstopSalt), id(factorySalt)];
  const done = async (name: string, o: xdr.Operation) => {
    saveDeployment({}, [name, (await send(o, admin)).hash]);
    console.log(name);
  };

  await done("deploy comet", createOp(me, BLEND_WASM.comet, [], cometSalt));
  await done("init comet", callOp(cometId, "init", addr(me), vec([addr(blndId), addr(demoUsdcId)]),
    vec([i128(8_000_000n), i128(2_000_000n)]), vec([i128(units("1000")), i128(units("25"))]), i128(30_000n)));
  await done("deploy emitter", createOp(me, BLEND_WASM.emitter, [], emitterSalt));
  await done("init emitter", op(new EmitterContract(emitterId).initialize({
    blnd_token: blndId, backstop: backstopId, backstop_token: cometId,
  })));
  await done("deploy pool factory", createOp(me, BLEND_WASM.poolFactory, [
    struct({ backstop: addr(backstopId), blnd_id: addr(blndId), pool_hash: bytes(BLEND_WASM.pool) }),
  ], factorySalt));
  await done("deploy backstop", createOp(me, BLEND_WASM.backstop, [
    addr(cometId), addr(emitterId), addr(blndId), addr(demoUsdcId), addr(poolFactoryId), vec([]),
  ], backstopSalt));
  saveDeployment({ cometId, emitterId, backstopId, poolFactoryId });
}

// 2. Ada's tokens: her collateral for both pools, and some USDC to cover interest on resets.
const d = loadDeployment();
if (!d.txs["fund Ada"]) {
  const ustry = new Asset("DUSTRY", me);
  const usdc = new Asset("DUSDC", me);
  await send([ustry, usdc].map((asset) => Operation.changeTrust({ asset })), ada, { soroban: false });
  const { hash } = await send([
    Operation.payment({ destination: ada.publicKey(), asset: ustry, amount: String(Number(DEMO.adaCollateral) * 2) }),
    Operation.payment({ destination: ada.publicKey(), asset: usdc, amount: "50000" }),
  ], admin, { soroban: false });
  saveDeployment({}, ["fund Ada", hash]);
}

// 3. The pools.
const curve = {
  decimals: 7, util: 800_0000, max_util: 990_0000,
  r_base: 1000, r_one: 100_0000, r_two: 200_0000, r_three: 500_0000,
  reactivity: 0, supply_cap: units("100000000"), enabled: true,
};
// USDC counts at 100% (l_factor 1) so the borrow limit is simply 75% of the collateral's value.
const ustryReserve: ReserveConfigV2 = { ...curve, index: 0, c_factor: DEMO.collateralFactor * 1e7, l_factor: 0 };
const usdcReserve: ReserveConfigV2 = { ...curve, index: 1, c_factor: 0, l_factor: 1e7 };

async function pool(field: "poolAId" | "poolBId", name: string, oracle: string) {
  const step = async (label: string, run: () => Promise<{ hash: string }>) => {
    const key = `${name}: ${label}`;
    if (loadDeployment().txs[key]) return;
    const { hash } = await run();
    saveDeployment({}, [key, hash]);
    console.log(key);
  };
  if (!loadDeployment()[field]) {
    const { hash, value } = await send<string>(op(new PoolFactoryContractV2(d.poolFactoryId).deployPool({
      admin: me, name, salt: newSalt(), oracle, min_collateral: 0n, backstop_take_rate: 0, max_positions: 4,
    })), admin);
    saveDeployment({ [field]: value }, [`${name}: deploy`, hash]);
    console.log(`${name}: ${value}`);
  }
  const id = loadDeployment()[field];
  const p = new PoolContractV2(id);
  for (const [asset, metadata] of [[d.demoUstryId, ustryReserve], [d.demoUsdcId, usdcReserve]] as const) {
    await step(`queue reserve ${metadata.index}`, () => send(op(p.queueSetReserve({ asset, metadata })), admin));
    await step(`set reserve ${metadata.index}`, () => send(op(p.setReserve(asset)), admin));
  }
  await step("join comet", () => send(callOp(d.cometId, "join_pool", i128(units("50000")),
    vec([i128(units("600000")), i128(units("20000"))]), addr(me)), admin));
  await step("fund backstop", () => send(op(new BackstopContractV2(d.backstopId).deposit({
    from: me, pool_address: id, amount: units("50000"),
  })), admin));
  await step("open", () => send(op(p.setStatus(0)), admin));
  await step("supply USDC", () => send(op(p.submit({
    from: me, spender: me, to: me,
    requests: [{ request_type: RequestType.Supply, address: d.demoUsdcId, amount: units(DEMO.poolLiquidity) }],
  })), admin));
  await step("Ada's collateral", () => send(op(p.submit({
    from: ada.publicKey(), spender: ada.publicKey(), to: ada.publicKey(),
    requests: [{ request_type: RequestType.SupplyCollateral, address: d.demoUstryId, amount: units(DEMO.adaCollateral) }],
  })), ada));
}
await pool("poolAId", "Pool A", d.demoFeedId);
await pool("poolBId", "Pool B", d.keelId);

// 4. What a borrow from Pool B touches on Stellar, recorded while its price is honest.
//    The demo needs it to send a borrow that it knows will be refused.
const borrow = op(new PoolContractV2(loadDeployment().poolBId).submit({
  from: ada.publicKey(), spender: ada.publicKey(), to: ada.publicKey(),
  requests: [{ request_type: RequestType.Borrow, address: d.demoUsdcId, amount: units("1") }],
}));
const tx = new TransactionBuilder(await server.getAccount(ada.publicKey()), { fee: "1000000", networkPassphrase: PASSPHRASE })
  .addOperation(borrow).setTimeout(60).build();
const sim = await server.simulateTransaction(tx);
if (!rpc.Api.isSimulationSuccess(sim)) throw new Error(`Pool B can't lend at an honest price: ${sim.error}`);
// Half again as much as it needed, so it fails on Blend's decision and not on a limit.
const { resources, resourceFee } = sim.transactionData.build();
const more = (n: number) => Math.ceil(n * 1.5);
const roomy = sim.transactionData
  .setResources(more(resources.instructions), more(resources.diskReadBytes), more(resources.writeBytes))
  .setResourceFee(resourceFee * 2n);
saveDeployment({ refusedBorrowData: roomy.build().toXdr("base64") });
console.log("Pool B lends at an honest price. Both pools are ready.");
