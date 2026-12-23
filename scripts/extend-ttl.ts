/**
 * Keep the demo alive on testnet. Stellar archives contracts and their data
 * unless someone extends them, so this extends everything the demo has ever
 * touched to the longest time the network allows. Safe to rerun.
 */
import { Operation, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { loadDeployment, saveDeployment } from "./lib";

const { keypair, PASSPHRASE, server, sleep } = await import("../apps/web/lib/server/stellar");

const admin = keypair("DEMO_ADMIN_SECRET");
const LEDGERS_PER_DAY = 17_280;
const BATCH = 15;

type Entry = { key: string; until: number };

/** What the demo needs, collected from the transactions that set it up and ran it. */
async function footprint(hashes: string[]): Promise<string[]> {
  const keys = new Set<string>();
  let gone = 0;
  await Promise.all(hashes.map(async (hash) => {
    const tx = await server.getTransaction(hash);
    if (tx.status === "NOT_FOUND") return void gone++;
    const { envelopeXdr } = tx;
    if (envelopeXdr.type !== "envelopeTypeTx" || envelopeXdr.v1.tx.ext.type !== "sorobanData") return;
    const { readOnly, readWrite } = envelopeXdr.v1.tx.ext.sorobanData.resources.footprint;
    for (const key of [...readOnly, ...readWrite]) {
      const lasting = key.type === "contractCode" ||
        (key.type === "contractData" && key.contractData.durability.name === "persistent");
      if (lasting) keys.add(key.toXdr("base64"));
    }
  }));
  if (gone) console.log(`${gone} old transactions are no longer available, so this uses the saved list too.`);
  return [...keys];
}

async function read(keys: string[]): Promise<Entry[]> {
  const out: Entry[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const { entries } = await server.getLedgerEntries(
      ...keys.slice(i, i + 100).map((k) => xdr.LedgerKey.fromXdr(k, "base64")));
    out.push(...entries.map((e) => ({ key: e.key.toXdr("base64"), until: e.liveUntilLedgerSeq ?? 0 })));
  }
  return out;
}

async function extend(keys: string[], ledgers: number) {
  const tx = new TransactionBuilder(await server.getAccount(admin.publicKey()), {
    fee: "1000000", networkPassphrase: PASSPHRASE,
  })
    .addOperation(Operation.extendFootprintTtl({ extendTo: ledgers }))
    .setSorobanData(new SorobanDataBuilder().setReadOnly(keys.map((k) => xdr.LedgerKey.fromXdr(k, "base64"))).build())
    .setTimeout(60)
    .build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(admin);
  const sent = await server.sendTransaction(ready);
  if (sent.status !== "PENDING") throw new Error(`Stellar didn't accept the transaction (${sent.status})`);
  for (let i = 0; i < 40; i++) {
    await sleep(1_000);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") return;
    if (got.status === "FAILED") throw new Error(`Extending failed: ${sent.hash}`);
  }
  throw new Error(`Not confirmed in time: ${sent.hash}`);
}

const site = process.env.SITE_URL ?? "https://keel-kappa-bice.vercel.app";
type Run = { steps: { txHash: string | null }[] };
const { data: runs } = (await (await fetch(`${site}/api/v1/demo/runs?limit=20`)).json()) as { data: Run[] };
const d = loadDeployment();
const hashes = [...Object.values(d.txs), ...runs.flatMap((r) => r.steps.flatMap((s) => s.txHash ?? []))];
const found = [...new Set([...d.liveEntries, ...(await footprint([...new Set(hashes)]))])];

// The network's own limit, less a day so a slow confirmation can't exceed it.
const settings = await server.getLedgerEntries(xdr.LedgerKey.configSetting(
  new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId.configSettingStateArchival })));
const setting = settings.entries[0]!.val;
if (setting.type !== "configSetting" || setting.configSetting.type !== "configSettingStateArchival") {
  throw new Error("Stellar didn't return its expiry limit");
}
const target = setting.configSetting.stateArchivalSettings.maxEntryTtl - LEDGERS_PER_DAY;

const { sequence: now } = await server.getLatestLedger();
const days = (until: number) => Math.round((until - now) / LEDGERS_PER_DAY);
const before = await read(found);
const keys = before.map((e) => e.key).sort();
// Transactions also name entries they looked for and didn't find. Those were never on the saved list.
const lost = d.liveEntries.filter((k) => !keys.includes(k));
if (lost.length) throw new Error(`Stellar has archived entries the demo needs:\n${lost.join("\n")}`);
console.log(`${keys.length} entries. The first expires in ${days(Math.min(...before.map((e) => e.until)))} days.`);

const short = before.filter((e) => e.until - now < target - LEDGERS_PER_DAY).map((e) => e.key);
for (let i = 0; i < short.length; i += BATCH) {
  await extend(short.slice(i, i + BATCH), target);
  console.log(`Extended ${Math.min(i + BATCH, short.length)} of ${short.length}`);
}

const first = Math.min(...(await read(keys)).map((e) => e.until));
const date = new Date(Date.now() + ((first - now) * 86_400_000) / LEDGERS_PER_DAY).toISOString().slice(0, 10);
saveDeployment({ liveEntries: keys, liveUntil: date });
console.log(`Everything now lasts ${days(first)} days, until about ${date}.`);
