# Keel, for agents

Facts and commands for reviewing or working on this repo. The [README](README.md) explains the project.

**What it is:** a price source for Blend v2 lending pools on Stellar that accept tokenized treasuries. It passes a bond's market price through only while that price is within 3% of what the bond's issuer says it is worth. Otherwise it gives no price, and the pool can't lend.

**Live:** https://keel-kappa-bice.vercel.app (plain-text summary: [/llms.txt](https://keel-kappa-bice.vercel.app/llms.txt))

## Check the claims without keys or a database

You need Node 22.12 or later and pnpm.

```bash
pnpm install
pnpm verify     # checks the claims below on Stellar; exits with an error if one fails
pnpm replay     # recomputes the 22 February 2026 result from public trades, in under a minute
pnpm test:js    # TypeScript tests; the API's database tests need a test database (see the README)
```

With Rust installed, `cargo test --workspace` runs the contract tests.

| Claim | How to check it | Code |
|---|---|---|
| A $5.35 trade set USTRY's price to $106.74 | `pnpm verify` | `data/replay/trades.json` |
| Keel refuses that price, and 1 of the 5,539 trades in the 30 days before | `pnpm replay` | `scripts/replay.ts` |
| Both demo pools run the Blend v2 code that Blend publishes | `pnpm verify` | `config/assets.ts` |
| The two pools differ only in their price source | `pnpm verify` | `scripts/setup-pools.ts` |
| In the same attack, Pool A paid out and Pool B refused | `pnpm verify`, or run it as shown below | `apps/web/lib/server/demo.ts` |
| At an honest price Pool B lends: the same loan was paid, refused during an attack, then paid again | `pnpm verify` | `LOANS` in `config/assets.ts` |
| Keel gives no price when the market price or the bond's value is too old or missing | `pnpm verify` | `contracts/keel/src/rules.rs` |
| The 3% limit was compared with others on the same trades | `pnpm replay` | `scripts/replay.ts` |
| The bond's value comes from its issuer, with a fingerprint on Stellar | `pnpm verify` | `contracts/keel-nav` |
| Keel can judge the prices real Blend pools on mainnet use | `pnpm verify`, or `curl https://keel-kappa-bice.vercel.app/api/v1/mainnet` | `apps/web/lib/server/mainnet.ts` |
| The contract on Stellar is built from this source | `pnpm contracts:build && pnpm verify`; needs the Stellar CLI and the same Rust version, 1.99.1 | `contracts/keel` |
| The Rust and TypeScript copies of the rule agree | `pnpm test` | `contracts/keel/testdata/parity.csv` |

## Run the attack from a terminal

This sends real testnet transactions from our demo accounts. Wait for each call to return, which takes 5 to 20 seconds. Only one run goes at a time. The limit is 12 a minute, and resets are counted separately.

```bash
API=https://keel-kappa-bice.vercel.app/api/v1
curl -X POST $API/demo/runs -H 'content-type: application/json' -d '{"kind":"PUSH"}'     # set the market feed to $107
curl $API/demo/state                                                                     # Pool A's borrow limit is up about 100×, Pool B's isn't
curl -X POST $API/demo/runs -H 'content-type: application/json' -d '{"kind":"BORROW"}'   # Pool A pays out, Pool B refuses
curl -X POST $API/demo/runs -H 'content-type: application/json' -d '{"kind":"RESET"}'    # put everything back
```

Each answer includes the transaction hashes. In a BORROW, the Pool B step has `"ok": false`: that refusal is the point of the demo.

## Run the site

You need a Postgres database. In `apps/web/.env` (copy `apps/web/.env.example`), only `DATABASE_URL` is required.

```bash
pnpm run setup   # once: installs, creates the tables, loads data
pnpm dev         # starts the site and the API on http://localhost:3000
```

The demo's buttons need testnet keys, which aren't in this repo. Without them everything else works, and the buttons say why they can't.

## Where things are

| Path | What's there |
|---|---|
| `contracts/keel/src/rules.rs` | The 3% rule and the median rule |
| `contracts/keel/src/lib.rs` | The price source Blend calls (SEP-40) |
| `contracts/keel-nav` | Stores what the bond is worth, with its fingerprint |
| `contracts/demo-feed` | The market feed we control, for the demo only |
| `packages/shared/src/rule.ts` | The TypeScript copy of the rule |
| `apps/web/app/api/v1` | API routes |
| `apps/web/lib/server` | Stellar, Blend, the bond's value, the demo and the real pools |
| `config/deployment.testnet.json` | Contract IDs and every setup transaction |

## What's a demo, and what's unfinished

See [What's real and what isn't](README.md#whats-real-and-what-isnt) and [Not done yet](README.md#not-done-yet).

## Conventions

- Prices are decimal strings in the API and integers with 14 decimals on Stellar. Never use floats for them.
- If you change the rule, change it in Rust and TypeScript. The parity test fails otherwise.
- Never invent a number for the site. It comes from the API or a linked source.
- Send transactions to testnet only. Mainnet is read, never written. Never commit keys.
