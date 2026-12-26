import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BLEND_WASM, USDC_RULES, USTRY_RULES } from "../../../../config/assets";
import { SourceLink } from "@/components/bits";
import { Readings } from "@/components/readings";
import { tradeSize } from "@/lib/format";
import { ETHERFUSE, GITHUB, testnetContract } from "@/lib/links";
import { deployment } from "@/lib/server/deployment";
import { replayView } from "@/lib/server/replay";

export const metadata: Metadata = {
  title: "Use Keel in your pool | Keel",
  description: "Set up Keel as the price source of a Blend v2 lending pool that accepts a tokenized treasury.",
};

const { points, summary } = replayView("30d");
const oddOne = points.find((p) => p.decision === "REFUSED")!;
const widest = Math.max(...points.filter((p) => p !== oddOne).map((p) => Math.abs(p.gapPct)));
const count = summary.totalPoints.toLocaleString("en-US");
const band = USTRY_RULES.bandBps / 100;
const hours = (secs: number) => secs / 3_600;

const SECTIONS = [
  ["pool", "Set it up"],
  ["band", "Choose the band"],
  ["worth", "Check the bond's value"],
  ["limits", "What Keel doesn't do"],
  ["blend", "Blend in this demo"],
] as const;

const DEPLOY = `pnpm contracts:build
stellar contract deploy --network testnet --source-account you \\
  --wasm target/wasm32v1-none/release/keel.wasm -- --admin you`;

const STORE = `stellar contract deploy --network testnet --source-account you \\
  --wasm target/wasm32v1-none/release/keel_nav.wasm -- --admin you
stellar contract invoke --network testnet --source-account you \\
  --id YOUR_VALUE_STORE -- set_keeper --keeper WRITER --allowed true`;

const PUSH = `stellar contract invoke --network testnet --source-account WRITER \\
  --id YOUR_VALUE_STORE -- push --keeper WRITER --asset YOUR_BOND \\
  --nav 108450000000000 --source_ts UNIX_SECONDS --source_sha256 SHA256_HEX`;

const RULE = `stellar contract invoke --network testnet --source-account you \\
  --id YOUR_KEEL -- set_asset --token YOUR_BOND --mode '{
  "NavBand": {
    "market": { "Sep40": ["YOUR_MARKET_FEED", { "Stellar": "YOUR_BOND" }] },
    "nav": "YOUR_VALUE_STORE",
    "band_bps": ${USTRY_RULES.bandBps},
    "max_market_age": ${USTRY_RULES.maxMarketAgeSecs},
    "max_nav_age": ${USTRY_RULES.maxNavAgeSecs}
  }
}'`;

const CHECK = `stellar contract invoke --network testnet --source-account you --send no \\
  --id ${deployment.keelId} -- check \\
  --asset '{ "Stellar": "${deployment.demoUstryId}" }'`;

const Code = ({ label, children }: { label: string; children: string }) => (
  <pre tabIndex={0} role="region" aria-label={label}><code>{children}</code></pre>
);

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div><dt>{name}</dt><dd>{children}</dd></div>
);

const Id = ({ id }: { id: string }) => <SourceLink href={testnetContract(id)}><code>{id}</code></SourceLink>;

export default function Docs() {
  return (
    <main className="docs">
      <h1>Use Keel in your pool</h1>
      <p>
        Keel is a price source for Blend v2 pools. Blend calls it like any other, so nothing in Blend changes. It
        compares two numbers because each fails alone: a trade can fake the market price, and the issuer&apos;s value
        alone misses a bond that really sells for less. You choose the price source when you create a pool, so Keel is
        for new pools.
      </p>
      <p>
        This
        version runs on Stellar testnet and hasn&apos;t been audited, so don&apos;t put real money behind it.
      </p>
      <nav className="toc" aria-label="On this page">
        {SECTIONS.map(([id, title]) => <a key={id} className="link" href={`#${id}`}>{title}</a>)}
      </nav>

      <section id="pool">
        <h2>Set it up</h2>
        <p>
          Only the admin of a Keel contract can add assets to it, so deploy your own. You need Rust with the{" "}
          <code>wasm32v1-none</code> target, the{" "}
          <SourceLink href="https://developers.stellar.org/docs/tools/cli">Stellar CLI</SourceLink>, and{" "}
          <SourceLink href={GITHUB}>our code</SourceLink>. In the commands, <code>you</code> is the name of your CLI key.
        </p>
        <h3>1. Deploy Keel</h3>
        <Code label="Commands to deploy Keel">{DEPLOY}</Code>
        <h3>2. Store what your bond is worth</h3>
        <p>Deploy the value store, and allow an account to write to it. <code>WRITER</code> is that account&apos;s CLI key.</p>
        <Code label="Commands to deploy the value store">{STORE}</Code>
        <p>
          Then write the value your bond&apos;s issuer publishes, with the time it&apos;s from and the sha256 of the
          response you read. The value has 14 decimals, so $1.0845 is <code>108450000000000</code>.
        </p>
        <Code label="Command to write the bond's value">{PUSH}</Code>
        <p>
          Something has to do this at least once a day, or Keel stops giving a price. Here the site does it on a
          schedule: see <code>apps/web/lib/server/nav.ts</code>.
        </p>
        <h3>3. Tell Keel how to price your bond</h3>
        <p>You also need a market price feed with the SEP-40 interface.</p>
        <Code label="Command to set a bond's rule">{RULE}</Code>
        <h3>4. Add a rule for every other asset in the pool</h3>
        <p>
          A Blend pool has one price source for all its assets. For coins with several price feeds, use{" "}
          <code>Median</code>: Keel takes the middle price of the ones that agree. Our USDC rule needs{" "}
          {USDC_RULES.minAgree} feeds within {USDC_RULES.maxDeviationBps / 100}% of their middle price.
        </p>
        <h3>5. Create the pool with Keel as its oracle</h3>
        <p>
          Pass your Keel contract as <code>oracle</code> when you deploy the pool. Blend v2 has no way to change a
          pool&apos;s oracle later, so an existing pool can&apos;t switch to Keel. Its lenders would have to move to a
          new one.
        </p>
        <dl className="facts">
          <Fact name="Interface">SEP-40. Blend calls <code>lastprice</code> and <code>decimals</code>.</Fact>
          <Fact name="Decimals">14</Fact>
          <Fact name="Our Keel contract"><Id id={deployment.keelId} /></Fact>
          <Fact name="Our value store"><Id id={deployment.keelNavId} /></Fact>
          <Fact name="A pool that uses it"><Id id={deployment.poolBId} /></Fact>
        </dl>
        <h3>See a decision and its reason</h3>
        <p>
          <code>lastprice</code> only says whether there&apos;s a price. <code>check</code> also says why. This asks our
          contract about Demo USTRY and sends no transaction:
        </p>
        <Code label="Command to ask Keel for its decision">{CHECK}</Code>
      </section>

      <section id="band">
        <h2>Choose the band</h2>
        <p>
          The band is how far the market price may stray from what the bond is worth. Too narrow, and ordinary trades
          stop your pool from lending. Too wide, and a fake price has more room: a price at the top of a {band}% band
          lets someone borrow {band}% more than they should.
        </p>
        <p>
          Test it on your bond&apos;s real trades first. We chose {band}% for USTRY by checking all {count} trades from
          the 30 days before the attack, and the attack itself, against several limits.{" "}
          <a className="link" href="/#thirty">See those 30 days</a>.
        </p>
        <table className="limits">
          <caption>What each limit would have refused</caption>
          <thead><tr><th scope="col">Limit</th><th scope="col">Normal trades</th><th scope="col">The attack</th></tr></thead>
          <tbody>
            {summary.limits.map((l) => (
              <tr key={l.pct} className={l.pct === band ? "ours" : undefined}>
                <th scope="row">{l.pct}%{l.pct === band && " (ours)"}</th>
                <td>{l.refusedNormal.toLocaleString("en-US")}</td>
                <td>{l.refusedAttack === summary.refusedAttack ? "Refused" : "Accepted"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          The one trade refused from 2% to 5% was worth {tradeSize(oddOne.quoteUsd)}, and rounding moved its price{" "}
          {oddOne.gapPct}%. Every other normal trade was within {widest}% of the bond&apos;s value. So {band}% leaves more
          than twice the room that normal trading used, and still caps what a fake price can add. Past values are
          estimates, because Etherfuse publishes only today&apos;s.
        </p>
        <dl className="facts">
          <Fact name="band_bps">{USTRY_RULES.bandBps}, which is {band}%. The unit is hundredths of a percent.</Fact>
          <Fact name="max_market_age">
            {hours(USTRY_RULES.maxMarketAgeSecs)} hours, in seconds. Blend rejects older prices anyway.
          </Fact>
          <Fact name="max_nav_age">
            {hours(USTRY_RULES.maxNavAgeSecs)} hours, in seconds. Keel dates its price by the older of the two numbers, so a
            longer limit wouldn&apos;t help: Blend would reject the price. Update the value at least once a day, weekends too.
          </Fact>
        </dl>
      </section>

      <section id="worth">
        <h2>Check the bond&apos;s value</h2>
        <p>
          Keel relies on one number it can&apos;t check itself: what the issuer says the bond is worth, also called its
          net asset value (NAV). For USTRY we read it from{" "}
          <SourceLink href={ETHERFUSE}>Etherfuse&apos;s public address</SourceLink> at least twice a day and write it to
          Stellar, dated by when Etherfuse last confirmed it. We also write the sha256 of the exact response, a fingerprint that changes if a single character does.
        </p>
        <p>
          Only accounts the store&apos;s admin allows can write to it, and it refuses a value older than the one it has.
        </p>
        <h3>Recent readings</h3>
        <p>
          Open a response to check it. Your browser hashes it and compares the result. The transaction shows the same
          fingerprint on Stellar. If that transaction didn&apos;t go through, the reading is marked
          &ldquo;Not written to Stellar&rdquo;.
        </p>
        <Readings />
      </section>

      <section id="limits">
        <h2>What Keel doesn&apos;t do</h2>
        <ul>
          <li>
            <b>It doesn&apos;t guess.</b> When it refuses, the pool gets no price at all. Until the price is back in the
            band, nobody can borrow against that asset, withdraw collateral from an open loan that involves it, or start
            a liquidation of one. Supplying and repaying still work.
          </li>
          <li>
            <b>It doesn&apos;t stop someone pausing your pool.</b> Where trading is thin, one trade of a few dollars can
            push the price out of the band. Nobody can borrow at the fake price, but the pause lasts until an honest one
            arrives. A borrower could also do it on purpose, to put off being liquidated.
          </li>
          <li>
            <b>It doesn&apos;t check the issuer.</b> If the issuer publishes a wrong value, or the account that writes it
            is stolen, Keel follows the wrong value.
          </li>
          <li>
            <b>It doesn&apos;t have a second source for USTRY&apos;s value.</b> RedStone had no USTRY feed on Stellar
            testnet when we checked on 23 December 2026.
          </li>
          <li><b>It doesn&apos;t keep past prices.</b> It only answers for now.</li>
          <li>
            <b>It doesn&apos;t cover a bond that trades rarely.</b> With no trade in {hours(USTRY_RULES.maxMarketAgeSecs)}{" "}
            hours there&apos;s no price, even if the last one was honest.
          </li>
        </ul>
      </section>

      <section id="blend">
        <h2>Blend in this demo</h2>
        <p>
          Both demo pools run Blend v2&apos;s own code, unmodified. We deployed our own copy because opening a pool on
          Blend&apos;s testnet deployment needs tokens that only Blend can issue. To check it, compare the code hash of
          each contract with{" "}
          <SourceLink href="https://github.com/blend-capital/blend-utils/blob/main/testnet.contracts.json">
            the ones Blend publishes
          </SourceLink>.
        </p>
        <dl className="facts">
          <Fact name="Pool A: market price"><Id id={deployment.poolAId} /></Fact>
          <Fact name="Pool B: Keel"><Id id={deployment.poolBId} /></Fact>
          <Fact name="Code hash of both"><code>{BLEND_WASM.pool}</code></Fact>
          <Fact name="Pool factory"><Id id={deployment.poolFactoryId} /></Fact>
          <Fact name="Its code hash"><code>{BLEND_WASM.poolFactory}</code></Fact>
        </dl>
        <div className="cta">
          <a className="btn pri" href="/#try">Try the attack</a>
          <a className="btn" href={GITHUB}>View on GitHub</a>
        </div>
      </section>
    </main>
  );
}
