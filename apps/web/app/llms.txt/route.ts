import { ATTACK_PRICE } from "@keel/shared";
import { USTRY_RULES } from "../../../../config/assets";
import { ATTACK_TRADE, BLOCKSEC, ETHERFUSE, GITHUB, REKT } from "@/lib/links";
import { deployment as d } from "@/lib/server/deployment";
import { replayView } from "@/lib/server/replay";

export const dynamic = "force-static";

/** The site in plain text, for agents and anyone reading without JavaScript. */
export function GET() {
  const { summary: s } = replayView("30d");
  const band = USTRY_RULES.bandBps / 100;
  const money = (n: string) => Number(n).toFixed(2);
  const text = `# Keel

> A price source for Blend lending pools on Stellar that accept tokenized treasuries. It gives a pool the bond's market price only while that price is within ${band}% of what the bond's issuer says it is worth. Otherwise it gives no price, and the pool can't lend.

Keel is for teams that run Blend pools, and for issuers who want their bonds accepted as collateral. It runs on Stellar testnet and hasn't been audited.

On 22 February 2026 a $${money(s.attackQuoteUsd)} trade set the price of USTRY, a tokenized US treasury, to $${money(s.attackMarketUsd)}. It was worth about $${money(s.navAtAttack)}. A Blend pool trusted the price and lost $10.97M. Replayed on the real trades, Keel refuses that price, and ${s.refusedNormal} of the ${s.totalPoints.toLocaleString("en-US")} trades in the 30 days before.

At an honest price a pool using Keel lends as normal. On 26 December 2026 the same loan from it was paid before an attack, refused during it, and paid again after. The README links the three transactions.

Why compare two numbers? A trade can fake the market price. The issuer's value alone misses a bond that really sells for less. Keel checks both inside the one price source a Blend pool reads, so Blend doesn't change. Blend fixes a pool's price source when the pool is made, so Keel is for new pools.

## Pages

- [Home](/): the attack, the replay, and the same attack on two live pools
- [Guide](/docs): set Keel up for a pool, choose the band, check the bond's value, and what Keel doesn't do
- [Source code](${GITHUB})
- [How to check every claim](${GITHUB}/blob/main/AGENTS.md)

## API

Every answer is {"data": …} or {"error": {"code", "message"}}. The pages load their live numbers from here.

- [GET /api/v1/live](/api/v1/live): USTRY's last market price, what it's worth, and Keel's decision
- [GET /api/v1/demo/state](/api/v1/demo/state): both demo pools right now
- [GET /api/v1/demo/runs](/api/v1/demo/runs): recent demo runs, with transaction hashes
- [GET /api/v1/replay?window=night](/api/v1/replay?window=night): the attack night. window=30d gives the 30 days before
- [GET /api/v1/nav](/api/v1/nav): recent readings of the bond's value. /api/v1/nav/{id}/raw gives the issuer's exact response
- [GET /api/v1/mainnet](/api/v1/mainnet): the prices real Blend pools on Stellar mainnet use for this issuer's bonds, and Keel's decision on each. We only read these pools
- [GET /api/v1/config](/api/v1/config): contract IDs and rules
- [GET /api/v1/health](/api/v1/health): what's up
- POST /api/v1/check with {"marketUsd":"106.74","navUsd":"1.0525"}: ask the Keel contract about any two prices
- POST /api/v1/demo/runs with {"kind":"PUSH"}, then "BORROW", then "RESET": run the attack with real testnet transactions. PUSH sets the demo's market feed to $${ATTACK_PRICE}

## Contracts on Stellar testnet

- Keel: ${d.keelId}
- Store for the bond's value: ${d.keelNavId}
- Market feed (we control this one, for the demo): ${d.demoFeedId}
- Pool A, which trusts the market price: ${d.poolAId}
- Pool B, which uses Keel: ${d.poolBId}

## Sources

- [What the bond is worth, from its issuer](${ETHERFUSE})
- [The trade that set the fake price](${ATTACK_TRADE})
- [Rekt on the loss](${REKT})
- [BlockSec on the cause](${BLOCKSEC})
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
