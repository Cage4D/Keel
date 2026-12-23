/** Deploy Keel, the NAV store and the demo feed. Creates and funds testnet keys on first run. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { Keypair, Operation, hash } from "@stellar/stellar-sdk";
import { contractIdFor, createOp, ensureKey, loadDeployment, newSalt, ROOT, saveDeployment } from "./lib";

const { addr, callOp, PASSPHRASE, send, server } = await import("../apps/web/lib/server/stellar");
const { xdr } = await import("@stellar/stellar-sdk");

const demoAdmin = ensureKey("DEMO_ADMIN_SECRET");
const ada = ensureKey("ADA_SECRET");
const keeper = ensureKey("KEEPER_SECRET");
const keelAdmin = ensureKey("KEEL_ADMIN_SECRET");

await Promise.all([demoAdmin, ada, keeper, keelAdmin].map(async (k) => {
  try {
    await server.getAccount(k.publicKey());
  } catch {
    await server.fundAddress(k.publicKey());
  }
}));
saveDeployment({ demoAdmin: demoAdmin.publicKey(), ada: ada.publicKey() });

const dir = process.env.WASM_DIR ?? path.join(ROOT, "target/wasm32v1-none/release");

async function deploy(field: "keelId" | "keelNavId" | "demoFeedId", file: string, deployer: Keypair) {
  const done = loadDeployment()[field];
  if (done && !process.argv.includes("--force")) return console.log(`${file} already deployed: ${done}`);
  const wasm = readFileSync(path.join(dir, `${file}.wasm`));
  await send(Operation.uploadContractWasm({ wasm }), deployer);
  const salt = newSalt();
  const id = contractIdFor(deployer.publicKey(), salt, PASSPHRASE);
  const wasmHash = Buffer.from(hash(wasm)).toString("hex");
  const { hash: tx } = await send(createOp(deployer.publicKey(), wasmHash, [addr(deployer.publicKey())], salt), deployer);
  saveDeployment({ [field]: id }, [`deploy ${file}`, tx]);
  console.log(`${file}: ${id}`);
}

// Different deployers, so these two can run side by side.
await Promise.all([
  deploy("keelId", "keel", keelAdmin).then(() => deploy("keelNavId", "keel_nav", keelAdmin)),
  deploy("demoFeedId", "demo_feed", demoAdmin),
]);

const { hash: tx } = await send(
  callOp(loadDeployment().keelNavId, "set_keeper", addr(keeper.publicKey()), xdr.ScVal.scvBool(true)),
  keelAdmin,
);
saveDeployment({}, ["set_keeper", tx]);
console.log("Keeper allowed to write what the bond is worth.");
