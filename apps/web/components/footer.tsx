import { ETHERFUSE, GITHUB, testnetContract } from "@/lib/links";
import { deployment } from "@/lib/server/deployment";
import { SourceLink } from "./bits";

export const Footer = () => (
  <footer>
    <div>
      <b className="logo">Keel</b>
      <p className="s">
        Lending pools that accept tokenized treasuries can&apos;t be drained by a fake price, because the price never
        strays far from what the bond is actually worth.
      </p>
    </div>
    <div>
      <h2>Product</h2>
      <ul>
        <li><a href="/#replay">Replay</a></li>
        <li><a href="/#try">Two pools</a></li>
        <li><a href="/docs">Use Keel in your pool</a></li>
      </ul>
    </div>
    <div>
      <h2>Sources</h2>
      <ul>
        <li><SourceLink href={ETHERFUSE}>Etherfuse</SourceLink></li>
        <li><SourceLink href="https://horizon.stellar.org">Stellar DEX via Horizon</SourceLink></li>
        <li><SourceLink href="https://docs.blend.capital">Blend</SourceLink></li>
      </ul>
    </div>
    <div>
      <h2>On Stellar testnet</h2>
      <ul>
        <li><SourceLink href={testnetContract(deployment.keelId)}>Keel</SourceLink></li>
        <li><SourceLink href={testnetContract(deployment.keelNavId)}>NAV store</SourceLink></li>
        <li><SourceLink href={testnetContract(deployment.demoFeedId)}>Demo market feed</SourceLink></li>
      </ul>
    </div>
    <div>
      <h2>Code</h2>
      <ul>
        <li><SourceLink href={GITHUB}>GitHub</SourceLink></li>
        <li><a href="/llms.txt">This site as plain text</a></li>
        <li>Built by Cage4D</li>
      </ul>
    </div>
  </footer>
);
