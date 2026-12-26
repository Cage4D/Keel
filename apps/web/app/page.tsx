import type { ReactNode } from "react";
import { DEMO, USTRY_RULES } from "../../../config/assets";
import { Labels, SourceLink } from "@/components/bits";
import { Counter } from "@/components/counter";
import { Demo } from "@/components/demo";
import { LivePanel } from "@/components/live-panel";
import { RealPools } from "@/components/real-pools";
import { Replay } from "@/components/replay";
import { TryNumbers } from "@/components/try-numbers";
import { ThirtyStrip } from "@/components/thirty-strip";
import { VaultStage } from "@/components/vault";
import { amount, clock, dollars, price, tradeSize, whole } from "@/lib/format";
import { ATTACK_TRADE, BLOCKSEC, GITHUB, PRICING_REPORT, REKT, testnetContract } from "@/lib/links";
import { deployment } from "@/lib/server/deployment";
import { replayView } from "@/lib/server/replay";

/** The attacker's own amounts, from the transactions linked beside them. */
const ATTACKER = { firstUstry: 13_003.2374199, secondUstry: 140_000, usdc: "1000196.70" };

const { points: normalTrades, summary } = replayView("30d");
const nightEvents = replayView("night").events;
const everyTrade = [...normalTrades, ...replayView("night").points.filter((p) => p.at >= "2026-02-22")];

const band = USTRY_RULES.bandBps / 100;
const attackAt = Date.parse(summary.attackAt);
const hourBefore = everyTrade
  .filter((p) => Date.parse(p.at) < attackAt && Date.parse(p.at) >= attackAt - 3_600_000)
  .reduce((sum, p) => sum + Number(p.quoteUsd), 0);
const refusedNormal = normalTrades.find((p) => p.decision === "REFUSED");
const worth = Number(summary.navAtAttack);
const toHundred = (n: number) => dollars(Math.round(n / 100) * 100);
const [, , usdcBorrow, , xlmBorrow] = nightEvents;

/** A still picture of the vault, for before the 3D loads and for browsers without it. */
const Poster = ({ of }: { of: string }) => (
  <div className="poster" data-of={of} style={{ backgroundImage: `url(/posters/${of}.webp)` }} aria-hidden />
);

const Section = ({ id, dark, right, wide, children }: {
  id: string;
  dark?: boolean;
  right?: boolean;
  wide?: boolean;
  children: ReactNode;
}) => (
  <section id={id} data-key={id} className={`${dark ? "dark" : ""} ${right ? "right" : ""}`}>
    {id !== "evidence" && id !== "mainnet" && <Poster of={id} />}
    <div className={wide ? "wide" : "box"}>{children}</div>
  </section>
);

export default function Home() {
  return (
    <>
      <VaultStage />
      <main id="top">
        <section data-key="hero" className="hero">
          <Poster of="hero" />
          <div>
            <p className="s">Built for Stellar Hacks: Full Orbit. For Blend lending pools that accept tokenized treasuries.</p>
            <h1>Keel stops a fake price from draining a lending pool.</h1>
            <p>
              Keel is a price source for lending pools. It checks USTRY&apos;s market price against what the bond is
              actually worth, published by its issuer. If the two are more than {band}% apart, Keel gives the pool no
              price, so nobody can borrow against a fake one.
            </p>
            <div className="cta">
              <a className="btn pri" href="#try">Try the attack</a>
              <a className="btn" href="#incident">See what happened on 22 Feb</a>
            </div>
          </div>
        </section>

        <Section id="incident" dark>
          <h2>A $5 trade. A $10.97M loss.</h2>
          <p>
            On 22 February 2026, one tiny trade made USTRY appear worth 100 times more than it really was, and a Blend
            pool that trusted that price lost $10.97M.
          </p>
          <p>This is the story of that night, and of the lock that would have held.</p>
          <p className="s">
            Sources: <SourceLink href={REKT}>Rekt</SourceLink>, <SourceLink href={BLOCKSEC}>BlockSec</SourceLink>,{" "}
            <SourceLink href={ATTACK_TRADE}>the trade on Stellar</SourceLink>.
          </p>
        </Section>

        <Section id="rewind" right>
          <p className="act">Rewind</p>
          <h2>First, understand the pool.</h2>
          <p>
            A Blend lending pool holds USDC deposited by lenders. Borrowers can take USDC from that pool by locking up
            collateral worth more than the amount they borrow.
          </p>
          <p>
            In our demonstration, Ada deposits {whole(DEMO.adaCollateral)} Demo USTRY and asks to borrow USDC. USTRY is
            Etherfuse&apos;s token for US Treasury bills on Stellar.
          </p>
          <Labels items={[
            { title: "Lenders' money", text: "The USDC deposited by lenders sits behind this door." },
            { title: "A loan request", text: "Turning the wheel asks to borrow against collateral." },
          ]} />
        </Section>

        <Section id="check" right>
          <h2>Before the pool lends, it needs a trustworthy price.</h2>
          <p>
            How much Ada can borrow depends on what her collateral is worth. Keel compares USTRY&apos;s market price with
            its Net Asset Value (NAV): what the underlying bond is worth, as published by its issuer. If the difference
            exceeds {band}%, Keel gives the pool no price, and the pool can&apos;t lend.
          </p>
          <p>
            Why check both? The market price alone can be faked. The NAV alone won&apos;t notice when the bond really
            sells for less.
          </p>
          <LivePanel />
          <noscript>
            <p>Live numbers need JavaScript. You can also read them <a className="link" href="/api/v1/live">from the API</a>.</p>
          </noscript>
          <TryNumbers attack={{ market: summary.attackMarketUsd, worth: Number(summary.navAtAttack).toFixed(4) }} />
          <Labels items={[
            { title: "The price", text: "What the pool is told USTRY is worth." },
            { title: "Keel's lock", text: `Slides back only when the price is within ${band}% of what the bond is worth.` },
          ]} />
        </Section>

        <Section id="thirty" right>
          <h2>Protection shouldn&apos;t mean rejecting everything.</h2>
          <p>
            Before the attack, USTRY traded normally. We replayed every USTRY trade from 23 January through 21 February
            2026, applying the same {band}% rule. <a className="link" href="/docs#band">Why {band}%?</a>
          </p>
          <p className="big">{whole(summary.refusedNormal)} of {whole(summary.totalPoints)}</p>
          <p className="s">
            honest trades refused.{" "}
            {refusedNormal && `It was worth ${tradeSize(refusedNormal.quoteUsd)}. At that size, rounding alone moved its price ${refusedNormal.gapPct}%.`}
          </p>
          <ThirtyStrip points={normalTrades} bandPct={band} />
          <Labels items={[
            { title: "Each trade", text: "Every tick is one USTRY trade, checked by the same rule." },
            { title: "Keel's lock", text: "Opens for every honest price, then locks again." },
          ]} />
        </Section>

        <Section id="replay" dark>
          <h2>Now rewind to the night of the attack.</h2>
          <p>
            In the hour before, all USTRY trades together came to {tradeSize(hourBefore)}. In a market that thin, a{" "}
            {tradeSize(summary.attackQuoteUsd)} trade was enough to push the price from about $1.06 to{" "}
            {price(summary.attackMarketUsd)}. Watch what happens when Keel applies the same rule.
          </p>
          <Replay />
          <Labels items={[{ title: "The price", text: "Follows the market through the night." }]} />
        </Section>

        <Section id="attack" dark>
          <p className="act">{clock(summary.attackAt)} UTC</p>
          <h2>The price goes to <em>$107.</em></h2>
          <p>
            One {tradeSize(summary.attackQuoteUsd)} trade pushes USTRY to {price(summary.attackMarketUsd)}. On paper,{" "}
            {whole(ATTACKER.firstUstry)} USTRY is suddenly worth about{" "}
            ${((ATTACKER.firstUstry * Number(summary.attackMarketUsd)) / 1e6).toFixed(2)} million.
          </p>
          <p>
            Keel sees a price roughly 100 times above what the bond is actually worth. It refuses to provide a price.
            The wheel spins. The door doesn&apos;t move.
          </p>
          <Labels items={[
            { title: "The price", text: <em>$107, about 100× what the bond is worth.</em> },
            { title: "Keel's lock", text: "Holds. Keel gives the pool no price." },
          ]} />
        </Section>

        <Section id="nokeel" dark>
          <h2>What happens when the pool trusts the price anyway?</h2>
          <p>
            The YieldBlox DAO pool on Blend v2 accepted the fake price. The attacker put up {whole(ATTACKER.firstUstry)}{" "}
            USTRY, really worth about {toHundred(ATTACKER.firstUstry * worth)}, and{" "}
            {usdcBorrow && <SourceLink href={usdcBorrow.url}>borrowed {amount(ATTACKER.usdc)} USDC</SourceLink>}.
          </p>
          <p>
            Two minutes later they added {whole(ATTACKER.secondUstry)} USTRY, worth about{" "}
            {toHundred(ATTACKER.secondUstry * worth)}, and{" "}
            {xlmBorrow && <SourceLink href={xlmBorrow.url}>took 61.2 million XLM</SourceLink>}. In total, $10.97 million
            left the pool.
          </p>
          <p>Blend&apos;s contracts worked as written. The problem was the price source the pool trusted.</p>
          <Labels items={[
            { title: "No lock", text: "Without Keel nothing checks the price, so nothing holds the door." },
            { title: "Lenders' money", text: `Gone: ${amount(ATTACKER.usdc)} USDC borrowed against about ${toHundred(ATTACKER.firstUstry * worth)} of USTRY.` },
          ]} />
        </Section>

        <Section id="counter">
          <h2>The same collateral could mean two very different things.</h2>
          <p>Here is what Ada&apos;s deposit in our demonstration pool is worth today, and what the fake price would make of it.</p>
          <Counter collateralFactor={DEMO.collateralFactor} />
          <Labels items={[
            { title: "Lenders' money", text: "How much can leave depends on the price the pool trusts." },
          ]} />
        </Section>

        <Section id="try" wide>
          <Demo bandPct={band} />
        </Section>

        <Section id="evidence" dark wide>
          <h2>The numbers speak for themselves.</h2>
          <div className="ev">
            <div><p className="n">$10.97M</p><p>left the pool.</p><p className="s"><SourceLink href={REKT}>Rekt</SourceLink></p></div>
            <div><p className="n">$5</p><p>trade set the fake price.</p><p className="s"><SourceLink href={ATTACK_TRADE}>The trade on Stellar</SourceLink></p></div>
            <div><p className="n">0</p><p>Blend bugs behind it. The cause was the price source its pool was set up with.</p><p className="s"><SourceLink href={BLOCKSEC}>BlockSec</SourceLink></p></div>
          </div>
          <p className="s">
            With Keel: {whole(summary.refusedAttack)} attack trade refused, and {whole(summary.refusedNormal)} of{" "}
            {whole(summary.totalPoints)} normal trades in the 30 days before.
          </p>
        </Section>

        <Section id="mainnet" dark wide>
          <h2>Would Keel work with real pools?</h2>
          <p className="lead">
            These Blend pools on Stellar mainnet list bonds from Etherfuse, the issuer of USTRY. We read the price each
            one uses, look up what the bond is worth, and ask the Keel contract about the two, with the {band}% limit we
            chose for USTRY.
          </p>
          <RealPools />
          <figure className="said">
            <blockquote>
              Listing a real-world asset as collateral &ldquo;works best if we can price it reliably around the
              clock.&rdquo;
            </blockquote>
            <figcaption>
              Royal Fool, CEO of Templar Protocol, a lending market on Stellar that accepts USTRY.{" "}
              <SourceLink href={PRICING_REPORT}>Said to RedStone</SourceLink> about its price feeds.
            </figcaption>
          </figure>
        </Section>

        <section data-key="close" className="close right">
          <Poster of="close" />
          <div>
            <h2>Don&apos;t let a fake price decide what your pool lends.</h2>
            <p>
              Keel helps lending pools that accept tokenized treasuries keep collateral prices close to what the
              underlying bond is actually worth. A price more than {band}% away from that gets no price.
            </p>
            <div className="cta">
              <a className="btn pri" href="/docs">Read the guide</a>
              <a className="btn" href={GITHUB}>View on GitHub</a>
            </div>
            <dl className="ids">
              <dt>Keel</dt><dd><SourceLink href={testnetContract(deployment.keelId)}>{deployment.keelId}</SourceLink></dd>
              <dt>NAV store</dt><dd><SourceLink href={testnetContract(deployment.keelNavId)}>{deployment.keelNavId}</SourceLink></dd>
              <dt>Network</dt><dd>Stellar testnet</dd>
            </dl>
          </div>
        </section>
      </main>
    </>
  );
}
