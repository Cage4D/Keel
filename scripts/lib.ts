import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Address, Keypair, Operation, StrKey, hash, xdr } from "@stellar/stellar-sdk";

export const ROOT = path.join(import.meta.dirname, "..");
export const ENV_FILE = path.join(ROOT, "apps/web/.env");
const DEPLOYMENT = path.join(ROOT, "config/deployment.testnet.json");

// Runs before any script imports a module that reads process.env.
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

type Deployment = Omit<typeof import("../config/deployment.testnet.json"), "txs" | "liveEntries"> & {
  txs: Record<string, string>;
  /** Everything the demo keeps on Stellar, for `contracts:extend`. */
  liveEntries: string[];
};

export const loadDeployment = (): Deployment => JSON.parse(readFileSync(DEPLOYMENT, "utf8"));

export function saveDeployment(change: Partial<Deployment>, tx?: [name: string, hash: string]) {
  const next = { ...loadDeployment(), ...change };
  if (tx) next.txs = { ...next.txs, [tx[0]]: tx[1] };
  writeFileSync(DEPLOYMENT, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

/** The contract ID a deployer gets for a salt, so contracts can be told each other's IDs up front. */
export function contractIdFor(deployer: string, salt: Buffer, networkPassphrase: string): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(networkPassphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(deployer).toScAddress(), salt }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXdr()));
}

export const newSalt = () => randomBytes(32);

export const createOp = (deployer: string, wasmHash: string, constructorArgs: xdr.ScVal[], salt: Buffer) =>
  Operation.createCustomContract({
    address: Address.fromString(deployer),
    wasmHash: Buffer.from(wasmHash, "hex"),
    constructorArgs,
    salt,
  });

/** Read a testnet key from apps/web/.env, creating it on first use. Never printed. */
export function ensureKey(name: string): Keypair {
  const existing = process.env[name];
  if (existing) return Keypair.fromSecret(existing);
  const kp = Keypair.random();
  const text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  writeFileSync(ENV_FILE, `${text.trimEnd()}\n${name}=${kp.secret()}\n`, { mode: 0o600 });
  process.env[name] = kp.secret();
  console.log(`Created ${name} (${kp.publicKey()})`);
  return kp;
}
