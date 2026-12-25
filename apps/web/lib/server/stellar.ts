import {
  Account, Address, Contract, Keypair, nativeToScVal, Networks, Operation, rpc, scValToNative,
  SorobanDataBuilder, StrKey, TransactionBuilder, xdr,
} from "@stellar/stellar-sdk";

export const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
export const PASSPHRASE = Networks.TESTNET;
export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const server = new rpc.Server(RPC_URL);
export type Net = { server: rpc.Server; passphrase: string };
const TESTNET: Net = { server, passphrase: PASSPHRASE };

/** Someone is waiting for these, so give up soon enough to tell them. */
const READ = { tries: 2, timeoutMs: 5_000 };
/** Halfway through a transaction it's worth waiting longer. */
const SEND = { tries: 3, timeoutMs: 8_000 };
/** Simulations don't check the account, so reads need no key. */
const READER = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/** Stellar couldn't be reached. Not the same as a transaction that failed. */
export class RpcUnavailable extends Error {}
/** A contract call or transaction that Stellar rejected. */
export class TxFailed extends Error {
  constructor(message: string, readonly hash: string | null = null, readonly returns: ContractReturn[] = []) {
    super(message);
  }
}

/** What one contract answered another while a transaction ran. */
export type ContractReturn = { contract: string; method: string; value: unknown };

/** Read those answers from the trace Stellar keeps of a transaction. */
function contractReturns(events: xdr.DiagnosticEvent[] = []): ContractReturn[] {
  return events.flatMap(({ event }) => {
    const { topics, data } = event.body.v0;
    if (!event.contractId || topics.length < 2 || scValToNative(topics[0]!) !== "fn_return") return [];
    return [{
      contract: StrKey.encodeContract(event.contractId.value),
      method: String(scValToNative(topics[1]!)),
      value: scValToNative(data),
    }];
  });
}

/** A retry must never repeat something that could send a transaction twice. */
export async function withRetry<T>(call: () => Promise<T>, { tries, timeoutMs } = READ): Promise<T> {
  let last: unknown;
  for (let i = 1; i <= tries; i++) {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), timeoutMs);
      });
      return await Promise.race([call(), timeout]);
    } catch (e) {
      last = e;
      if (i < tries) await sleep(300 * i);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new RpcUnavailable(last instanceof Error ? last.message : String(last));
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const addr = (id: string) => Address.fromString(id).toScVal();
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const u64 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" });
export const u32 = (n: number) => xdr.ScVal.scvU32(n);
export const sym = (s: string) => xdr.ScVal.scvSymbol(s);
export const vec = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
export const bytes = (hex: string) => xdr.ScVal.scvBytes(Buffer.from(hex, "hex"));
/** SEP-40's `Asset::Stellar(token)`. */
export const stellarAsset = (token: string) => vec([sym("Stellar"), addr(token)]);

export function callOp(contractId: string, method: string, ...args: xdr.ScVal[]): xdr.Operation {
  return new Contract(contractId).call(method, ...args);
}

function build(source: Account, ops: xdr.Operation[], networkPassphrase: string = PASSPHRASE) {
  const b = new TransactionBuilder(source, { fee: "1000000", networkPassphrase });
  for (const op of ops) b.addOperation(op);
  return b.setTimeout(60);
}

/** Ask a contract without sending anything. */
export async function simulate<T = unknown>(op: xdr.Operation, net = TESTNET): Promise<T> {
  const tx = build(new Account(READER, "0"), [op], net.passphrase).build();
  const res = await withRetry(() => net.server.simulateTransaction(tx));
  if (!rpc.Api.isSimulationSuccess(res)) throw new TxFailed(res.error);
  return scValToNative(res.result!.retval) as T;
}

export const read = <T = unknown>(contractId: string, method: string, ...args: xdr.ScVal[]) =>
  simulate<T>(callOp(contractId, method, ...args));

async function submit(tx: ReturnType<TransactionBuilder["build"]>, signers: Keypair[]) {
  tx.sign(...signers);
  const hash = Buffer.from(tx.hash()).toString("hex");
  for (let i = 0; ; i++) {
    // Sending the same signed transaction again is safe: it can only be applied once.
    const sent = await withRetry(() => server.sendTransaction(tx), SEND);
    if (sent.status === "PENDING" || sent.status === "DUPLICATE") break;
    if (sent.status === "TRY_AGAIN_LATER" && i < 5) {
      await sleep(1_500);
      continue;
    }
    throw new TxFailed(`Stellar didn't accept the transaction (${sent.status})`);
  }
  for (let i = 0; i < 40; i++) {
    await sleep(1_000);
    const got = await withRetry(() => server.getTransaction(hash), SEND);
    if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) return { hash, result: got };
    if (got.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new TxFailed("The transaction failed on Stellar", hash, contractReturns(got.diagnosticEventsXdr));
    }
  }
  throw new TxFailed("The transaction wasn't confirmed in time", hash);
}

/** Sign, send and wait. Throws `TxFailed` if Stellar rejects it. */
export async function send<T = unknown>(
  ops: xdr.Operation | xdr.Operation[],
  signer: Keypair,
  opts: { soroban?: boolean; sorobanData?: xdr.SorobanTransactionData } = {},
): Promise<{ hash: string; value: T }> {
  const source = await withRetry(() => server.getAccount(signer.publicKey()), SEND);
  const b = build(source, Array.isArray(ops) ? ops : [ops]);
  if (opts.sorobanData) b.setSorobanData(opts.sorobanData);
  let tx = b.build();
  if (opts.soroban !== false) {
    const sim = await withRetry(() => server.simulateTransaction(tx), SEND);
    if (!rpc.Api.isSimulationSuccess(sim)) throw new TxFailed(sim.error);
    tx = rpc.assembleTransaction(tx, sim).build();
  }
  const { hash, result } = await submit(tx, [signer]);
  const value = result.returnValue ? scValToNative(result.returnValue) : undefined;
  return { hash, value: value as T };
}

/**
 * Send a contract call without simulating it first, so a call we expect to fail
 * still lands on Stellar and gets a hash. `data` is the footprint of the same
 * call from when it could succeed. The signer approves the call itself, which
 * simulating would normally fill in: without it the call fails for that reason.
 */
export async function sendUnchecked(op: xdr.Operation, signer: Keypair, data: string) {
  const source = await withRetry(() => server.getAccount(signer.publicKey()), SEND);
  const tx = build(source, [approvedBySource(op)])
    .setSorobanData(new SorobanDataBuilder(data).build())
    .build();
  return submit(tx, [signer]);
}

function approvedBySource(op: xdr.Operation): xdr.Operation {
  if (op.body.type !== "invokeHostFunction") throw new Error("Not a contract call");
  const { hostFunction } = op.body.invokeHostFunctionOp;
  if (hostFunction.type !== "hostFunctionTypeInvokeContract") throw new Error("Not a contract call");
  const approval = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(hostFunction.invokeContract),
      subInvocations: [],
    }),
  });
  return Operation.invokeHostFunction({ func: hostFunction, auth: [approval] });
}

export function keypair(name: "DEMO_ADMIN_SECRET" | "ADA_SECRET" | "KEEPER_SECRET" | "KEEL_ADMIN_SECRET") {
  const secret = process.env[name];
  if (!secret) throw new Error(`${name} isn't set`);
  return Keypair.fromSecret(secret);
}
