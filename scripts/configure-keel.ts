/** Create the demo tokens, write today's USTRY value on-chain, and give Keel its rules. */
import { Asset, Operation, xdr } from "@stellar/stellar-sdk";
import { formatUnits, parseUnits } from "@keel/shared";
import { loadDeployment, saveDeployment } from "./lib";

const { addr, callOp, i128, keypair, PASSPHRASE, send, server, stellarAsset, sym, u32, u64, vec } =
  await import("../apps/web/lib/server/stellar");
const { REDSTONE_TESTNET, REFLECTOR_TESTNET, USDC_RULES, USTRY_RULES } = await import("../config/assets");
const { fetchEtherfuse } = await import("../apps/web/lib/server/etherfuse");

const admin = keypair("DEMO_ADMIN_SECRET");
const keeper = keypair("KEEPER_SECRET");
const keelAdmin = keypair("KEEL_ADMIN_SECRET");

/** The codes start with D so nobody mistakes these for the real tokens. */
async function token(field: "demoUstryId" | "demoUsdcId" | "blndId", code: string) {
  const asset = new Asset(code, admin.publicKey());
  const id = asset.contractId(PASSPHRASE);
  try {
    await server.getContractInstance(id);
  } catch {
    const { hash } = await send(Operation.createStellarAssetContract({ asset }), admin);
    saveDeployment({}, [`create ${code}`, hash]);
  }
  saveDeployment({ [field]: id });
  console.log(`${code}: ${id}`);
}
await token("demoUstryId", "DUSTRY");
await token("demoUsdcId", "DUSDC");
await token("blndId", "DBLND");

const d = loadDeployment();
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, val]) => new xdr.ScMapEntry({ key: sym(k), val })));

const reading = await fetchEtherfuse();
const feedPrice = (tokenId: string, price: bigint) => callOp(d.demoFeedId, "set_price", addr(tokenId), i128(price));

const [navTx] = await Promise.all([
  send(callOp(d.keelNavId, "push", addr(keeper.publicKey()), addr(d.demoUstryId), i128(reading.nav),
    u64(Math.floor(reading.sourceTime.getTime() / 1000)), xdr.ScVal.scvBytes(Buffer.from(reading.sha256, "hex"))), keeper),
  (async () => {
    await send(feedPrice(d.demoUstryId, reading.nav), admin);
    await send(feedPrice(d.demoUsdcId, parseUnits("1")), admin);
  })(),
  (async () => {
    const ustry = await send(callOp(d.keelId, "set_asset", addr(d.demoUstryId), vec([sym("NavBand"), struct({
      band_bps: u32(USTRY_RULES.bandBps),
      market: vec([sym("Sep40"), addr(d.demoFeedId), stellarAsset(d.demoUstryId)]),
      max_market_age: u64(USTRY_RULES.maxMarketAgeSecs),
      max_nav_age: u64(USTRY_RULES.maxNavAgeSecs),
      nav: addr(d.keelNavId),
    })])), keelAdmin);
    const usdc = await send(callOp(d.keelId, "set_asset", addr(d.demoUsdcId), vec([sym("Median"), struct({
      max_age: u64(USDC_RULES.maxAgeSecs),
      max_deviation_bps: u32(USDC_RULES.maxDeviationBps),
      min_agree: u32(USDC_RULES.minAgree),
      sources: vec([
        vec([sym("Sep40"), addr(REFLECTOR_TESTNET), vec([sym("Other"), sym("USDC")])]),
        vec([sym("RedStone"), addr(REDSTONE_TESTNET), xdr.ScVal.scvString("USDC")]),
      ]),
    })])), keelAdmin);
    saveDeployment({}, ["set_asset DUSTRY", ustry.hash]);
    saveDeployment({}, ["set_asset DUSDC", usdc.hash]);
  })(),
]);
saveDeployment({}, ["first nav push", navTx.hash]);

const { lastPrice } = await import("../apps/web/lib/server/keel");
for (const [name, id] of [["Demo USTRY", d.demoUstryId], ["Demo USDC", d.demoUsdcId]] as const) {
  const p = await lastPrice(d.keelId, id);
  console.log(`Keel's price for ${name}: ${p ? `$${formatUnits(p.price)}` : "none"}`);
}
