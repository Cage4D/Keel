# Keel

[![CI](https://github.com/Cage4D/Keel/actions/workflows/ci.yml/badge.svg)](https://github.com/Cage4D/Keel/actions/workflows/ci.yml)

Keel stops a fake price from draining lending pools that accept tokenized treasuries, by refusing any price more than 3% from what the bond is worth.

On 22 February 2026, one $5.35 trade on the Stellar DEX made USTRY, a tokenized US treasury, look 100 times more valuable. A Blend lending pool believed it and lost [about $10.97M](https://rekt.news/yieldblox-rekt). BlockSec [traced it](https://blocksec.com/blog/yieldblox-dao-incident-on-stellar-oracle-misconfiguration-enabled-a-10m-drain) to how the pool was configured, not to a bug in Blend.

Keel is a price source that Blend pools can use without changing Blend. It passes the market price through only while that price is within 3% of what the bond's issuer says it is worth. Otherwise it gives no price, and the pool can't lend.

**Try it: [keel-kappa-bice.vercel.app](https://keel-kappa-bice.vercel.app).** No wallet or account needed. To set it up for your own pool, read [the guide](https://keel-kappa-bice.vercel.app/docs).

**Who it's for:** teams that run Blend lending pools, and issuers who want their bonds accepted as collateral.

Built for Stellar Hacks: Full Orbit. **Status:** it works on Stellar testnet and hasn't been audited. See [what's not done yet](#not-done-yet).

![Two pools after the same attack: Pool A paid out about 1 million USDC, and Pool B refused](docs/images/two-pools.png)

## Check Keel in two minutes

1. **Run the attack.** Open [the two pools](https://keel-kappa-bice.vercel.app/#try), then click **Push the price to $107** and **Borrow like the attacker**. Pool A pays out and Pool B, which uses Keel, refuses. Each step links to its transaction.
2. **See Pool B lend.** Refusing everything would be easy. The same 10,000 USDC loan was [paid](https://stellar.expert/explorer/testnet/tx/67e2adf8c3860959be2a32a4258504afb70378ecf4fc3aca8214fc5d975782af) before an attack, [refused](https://stellar.expert/explorer/testnet/tx/f0a180b4dda1def2186ff76fc5b38b2a9306909c44fc686488d60af9c7059297) during it, and [paid again](https://stellar.expert/explorer/testnet/tx/d3eff3dacfdf27097c882672c3d0f835a4e6e20769e8525521bb6c1653d005df) once the price recovered.
3. **Check our claims.** `pnpm install && pnpm verify` tests them against Stellar, with no keys and no database.
4. **Read the rule.** It's in [rules.rs](contracts/keel/src/rules.rs). See also [the contract IDs](#on-stellar-testnet), [what's real and what isn't](#whats-real-and-what-isnt) and [what's not done yet](#not-done-yet).

## How it fits together

```mermaid
flowchart LR
    M["Market price"] --> K{"Keel<br/>Within 3%, and<br/>both recent?"}
    I["What the bond is worth,<br/>from its issuer"] --> V["Bond value store<br/>value, time and<br/>fingerprint"]
    V --> K
    K -- Yes --> P["Gives the market price"] --> L["Blend pool can lend"]
    K -- No --> N["Gives no price"] --> R["Blend pool refuses<br/>the loan"]
```

Keel, the bond value store and the pools are contracts on Stellar. Blend asks Keel for a price the way it asks any other price source. In the demo, the market price comes from a feed we control, so that anyone can repeat the attack.

## What's new

Pools usually rely on one of two numbers: what a bond trades at, or what its issuer says it's worth. Each fails alone. Keel compares the two inside the one price source that a Blend pool reads, so Blend itself doesn't change.

| Check | What it compares the price with | Where it falls short for a thinly traded bond |
|---|---|---|
| Median of several feeds | Other feeds | If they all follow the same market, one fake trade moves them all, and they agree on the wrong price |
| Limit on sudden jumps | The last price | A price can be walked up in small steps, each within the limit |
| Average over time | Recent prices | A fake price that nobody trades against pulls the average up |
| The issuer's value alone | Nothing | A trade can't move it, but it misses a bond that really sells for less. The pool keeps lending at the full value |
| **Keel** | **The market price with the issuer's value** | You have to trust the issuer, and a small trade can [pause the pool](#how-keel-decides) |

This works only for assets with a published value, such as tokenized treasuries. For the demo's USDC, Keel uses a median too.

## Why it matters

- **Lenders need a price they can trust.** Royal Fool, CEO of Templar Protocol, a lending market on Stellar that accepts USTRY, says listing a real-world asset as collateral "works best if we can price it reliably around the clock" ([source](https://blog.redstone.finance/2026/08/26/from-issuance-to-markets-pricing-rwas-on-stellar/)).
- **Thin markets can't give one.** After the attack, Reflector, whose feed the pool used, said there's no adequate price to quote when one market maker runs a market that hardly trades ([reported by Rekt](https://rekt.news/yieldblox-rekt)).
- **Little of the supply gets used.** By RedStone's count in August 2026, Stellar had more than $3B in tokenized real-world assets, and the Blend pools that accept them held just over $2M ([source](https://blog.redstone.finance/2026/08/26/from-issuance-to-markets-pricing-rwas-on-stellar/)).

They were describing the problem, not endorsing Keel. Royal Fool was talking about RedStone's price feeds.

## Would it work with real pools?

Three Blend pools on Stellar mainnet that we found list bonds from Etherfuse, USTRY's issuer: Etherfuse, Orbit and YieldBlox. [The site](https://keel-kappa-bice.vercel.app/#mainnet) reads the price each one uses and asks the Keel contract about it. On 25 December 2026 it accepted all 7 prices, so the 3% limit wouldn't have got in the way.

These pools aren't ours and don't use Keel. None of them was taking new loans that day, and Blend [can't change a pool's price source](https://docs.blend.capital/pool-creators/selecting-an-oracle) once the pool exists. So Keel is for new pools, such as those on [Blend v2.1](https://docs.blend.capital/mainnet-deployments), which runs the same pool code.

## Check it yourself

### The main claims: one command, no keys, no database

```bash
pnpm install && pnpm verify
```

It checks on Stellar that the attack trade happened, that Keel refuses its price, that both demo pools run Blend's own code and differ only in their price source, that the bond's value matches its issuer's, and what Keel says about the prices real pools use. It sends no transactions. [AGENTS.md](AGENTS.md) lists each claim with the code behind it.

### The replay: no keys, no database

```bash
pnpm install && pnpm replay
```

It fetches every USTRY/USDC trade from 23 January to 22 February 2026 from Stellar's public records and asks the Keel contract about each one. It takes under a minute:

```
Attack trade: 2026-02-22T00:10:21Z, $5.35 at $106.74 a token.
The bond was worth about $1.0525.
Keel refused 1 of 1 attack trades, and 1 of 5539 trades in the 30 days before.
```

![The replay stopped at 00:10 UTC, when a $5.35 trade sets the price to $106.74 and Keel refuses it](docs/images/replay.png)

Reports of that night differ in the details. Rekt calls it a 50-cent trade, but [Stellar's record](https://stellar.expert/explorer/public/tx/60fe039e96e88402d175c8de68e80651874ab125880dd384a1636914ba95bef1) shows about 0.05 USTRY bought for $5.35. They date the attack to 00:25 UTC. The trade came first, at 00:10, and the loans it made possible at 00:22 and 00:24. The $10.97M loss is Rekt's figure, and BlockSec says more than $10M.

The one normal trade it refused was worth $0.000001. At that size, rounding alone moved its price 5.7%.

### The same attack on two live pools

Both are Blend v2 pools on Stellar testnet, with the same tokens, the same limits and the same borrower. Only the price source differs. The borrower, Ada, asks each for 1,000,196.70 USDC, the amount the attacker borrowed.

| Step | Result | Transaction |
|---|---|---|
| Set the market feed to $107 | | [0c1f9f52…](https://stellar.expert/explorer/testnet/tx/0c1f9f5232e3f07c72de075ed39af49b86fa0919976567fc772724172b98fca8) |
| Borrow from Pool A, which trusts the market price | **Paid out** | [a67aa352…](https://stellar.expert/explorer/testnet/tx/a67aa352a5b0712b84d391a44d71a2abd0bae2b8398b8e091c78f34a2c7da291) |
| Borrow from Pool B, which uses Keel | **Refused** | [6d58a7f6…](https://stellar.expert/explorer/testnet/tx/6d58a7f6226f3d2a7c8d5b90f466cf6d179dfb5337e2c10ae772eab481178479) |
| Repay and put the feed back | | [d0c6e058…](https://stellar.expert/explorer/testnet/tx/d0c6e05805e54bd3a5c5e174bf5b09d6a2555688a86bd7f0b46ca5614061a2d9), [eabd2dd1…](https://stellar.expert/explorer/testnet/tx/eabd2dd1ef14a9c1eaa02c7b789cb3c5470b11aa6eb234be7c8eb4a027913998) |

### An honest loan, before and after

A pool that never lends is safe and useless. So on 26 December 2026 Ada asked Pool B for the same 10,000 USDC loan three times, repaying it each time it was paid.

| When | Market price | Result | Transaction |
|---|---|---|---|
| Before the attack | Honest | **Paid** | [67e2adf8…](https://stellar.expert/explorer/testnet/tx/67e2adf8c3860959be2a32a4258504afb70378ecf4fc3aca8214fc5d975782af) |
| During it | Pushed to $107 | **Refused** | [f0a180b4…](https://stellar.expert/explorer/testnet/tx/f0a180b4dda1def2186ff76fc5b38b2a9306909c44fc686488d60af9c7059297) |
| After the reset | Honest | **Paid** | [d3eff3da…](https://stellar.expert/explorer/testnet/tx/d3eff3dacfdf27097c882672c3d0f835a4e6e20769e8525521bb6c1653d005df) |

The refusal in the middle is also Keel's cost: an honest borrower has to wait for an honest price too.

## How to run

You need Node 22.12 or later, pnpm, and any Postgres database.

```bash
cp apps/web/.env.example apps/web/.env   # then set DATABASE_URL
pnpm run setup                           # installs, creates the tables, loads data
pnpm dev                                 # http://localhost:3000
```

Use `pnpm run setup`, not `pnpm setup`, which is a pnpm command of its own.

This reads the contracts below. Sending the demo's transactions needs its keys, which aren't in this repo. To run your own, install Rust with the `wasm32v1-none` target and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli), replace the contents of `config/deployment.testnet.json` with the same fields set to `""`, `liveEntries` to `[]` and `txs` to `{}`, then:

```bash
pnpm contracts:build && pnpm contracts:deploy && pnpm keel:configure && pnpm pools:setup
```

### Tests

```bash
pnpm test
```

This runs the contract tests, including property tests of the 3% rule, and the TypeScript tests. The API's database tests are skipped unless you give them a test database. Create its tables first:

```bash
DATABASE_URL=postgresql://localhost/keel_test DIRECT_URL=postgresql://localhost/keel_test pnpm db:migrate
TEST_DATABASE_URL=postgresql://localhost/keel_test pnpm test:js
```

 The rule exists twice, in Rust and in TypeScript, and both are checked against [the same table](contracts/keel/testdata/parity.csv) and against the contract's decision on all 5,556 replayed trades.

## On Stellar testnet

| Contract | ID |
|---|---|
| Keel | [`CAKUQJNZGAVM4VUWSZOSVXOUUQJFKE5J2IY3ERF74HTDVOOGAVWJAAUA`](https://stellar.expert/explorer/testnet/contract/CAKUQJNZGAVM4VUWSZOSVXOUUQJFKE5J2IY3ERF74HTDVOOGAVWJAAUA) |
| Bond value store | [`CC2B4OAK4Z2QARYASDQNWQSHQ7FNWIGSYETQC5DFELNRI5WE3BYWU566`](https://stellar.expert/explorer/testnet/contract/CC2B4OAK4Z2QARYASDQNWQSHQ7FNWIGSYETQC5DFELNRI5WE3BYWU566) |
| Market feed (we control this one, for the demo) | [`CCOWA753T3OZNZFCKABKCQTQ3L2TB6HRYT5BEXEOIL2FHBT2EOC3UMB7`](https://stellar.expert/explorer/testnet/contract/CCOWA753T3OZNZFCKABKCQTQ3L2TB6HRYT5BEXEOIL2FHBT2EOC3UMB7) |
| Pool A: market price | [`CC4H5K5Q2FKV3MBEO54VKJPO3AYB6Y4RFZHAT372UJRSUKML2PCEFJTC`](https://stellar.expert/explorer/testnet/contract/CC4H5K5Q2FKV3MBEO54VKJPO3AYB6Y4RFZHAT372UJRSUKML2PCEFJTC) |
| Pool B: Keel | [`CABUKOMCZEYPAXUWMIKHKDKYKMV2RFHRTIS5U6ANVARYDQD67HP2SF33`](https://stellar.expert/explorer/testnet/contract/CABUKOMCZEYPAXUWMIKHKDKYKMV2RFHRTIS5U6ANVARYDQD67HP2SF33) |

Every setup transaction is in [config/deployment.testnet.json](config/deployment.testnet.json).

Stellar archives contracts that nobody extends. These last until about 20 June 2027, and `pnpm contracts:extend` renews them. Stellar also resets its testnet a few times a year, which erases everything on it. No 2027 dates were [announced](https://developers.stellar.org/docs/networks) as of 23 December 2026. After a reset, the contracts need deploying again, and the replay's data stays in this repo.

## What's real and what isn't

- **Real:** the bond's value (from [Etherfuse](https://api.etherfuse.com/lookup/bonds/cost/USTRY), its issuer), the trades and the real pools' prices (from Stellar mainnet, which we only read), the USDC price (Reflector and RedStone on testnet), and every transaction in the demo.
- **Ours, for the demo:** the market feed, so that the attack can be repeated, and the tokens Demo USTRY, Demo USDC and the pool's backstop token.
- **Blend** is our own deployment of Blend v2, unmodified. It uses the code hashes Blend publishes for testnet, listed in [config/assets.ts](config/assets.ts). Blend's own testnet backstop needs tokens only Blend can issue.
- **Estimated:** what the bond was worth in the past. Etherfuse publishes only today's value, so the replay works back from it using the published yearly rate.
- **Replay prices** are single trades. The pool that was attacked read a feed that Reflector updates from those trades.

## Not done yet

- **Testnet only, and not audited.** Don't put real money behind it.
- **Existing Blend pools can't switch to it.** Blend v2 fixes a pool's price source when the pool is made.
- **No real pool uses it yet.**
- **One source for the bond's value.** RedStone had no USTRY feed on Stellar testnet when we checked on 23 December 2026.
- **One account writes that value to Stellar, and we control it.** Anyone can check what it writes, but nothing stops it writing a wrong value.
- **Not tested** on a real phone or with a screen reader. We used browser emulation and automated accessibility checks.

## How Keel decides

1. It reads the market price, and what the bond is worth according to its issuer.
2. If the market price is more than 3% away, or either number is too old, it gives no price.
3. Blend can't value the collateral without a price, so it refuses the loan.

Keel trusts the issuer's number, so that number is easy to check: each one is stored on Stellar with its time and a sha256 of Etherfuse's exact response. [The guide](https://keel-kappa-bice.vercel.app/docs#worth) lists recent ones, and your browser can check each response against its fingerprint.

Refusing has a cost. While Keel gives no price, nobody can borrow against the bond, withdraw collateral from an open loan or start a liquidation. Supplying and repaying still work. Where trading is thin, a trade of a few dollars is enough to cause this, and a borrower could do it on purpose to put off being liquidated. It lasts until an honest price arrives.

### Why 3%?

We ran the same trades through the rule at other limits. `pnpm replay` prints this too.

| Limit | Normal trades refused, of 5,539 | The attack |
|---|---:|---|
| 0.5% | 3,403 | Refused |
| 1% | 3 | Refused |
| 2% | 1 | Refused |
| **3%** | **1** | **Refused** |
| 5% | 1 | Refused |
| 6% | 0 | Refused |

All of these stop the attack, so the question is how much room to leave. Apart from the $0.000001 trade, every normal trade was within 1.3% of what the bond was worth. 3% leaves more than twice that room, and a fake price inside it can add at most 3% to a loan. 6% would accept that last trade too, but it doubles what a fake price can add.

These are 30 days of one bond, measured against estimated past values. [The guide](https://keel-kappa-bice.vercel.app/docs#band) explains how to choose a limit for another bond.

## Layout

| Path | What's there |
|---|---|
| `contracts/keel` | The price source and its rule |
| `contracts/keel-nav` | Stores what the bond is worth |
| `contracts/demo-feed` | The market feed we control |
| `apps/web` | The site and its API |
| `packages/shared` | Types and the TypeScript copy of the rule |
| `scripts` | Deploy, set up and replay |
| `data/replay` | The trades and the replay's result |

## Licence

[MIT](LICENSE)
