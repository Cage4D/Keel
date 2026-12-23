import type { ConfigView } from "@keel/shared";
import { assets, BLEND_WASM } from "../../../../../../config/assets";
import { deployment, POOLS } from "@/lib/server/deployment";
import { NAV_URL } from "@/lib/server/etherfuse";
import { route } from "@/lib/server/http";
import { EXPLORER } from "@/lib/server/stellar";

export const dynamic = "force-dynamic";

export const GET = route(async (): Promise<ConfigView> => ({
  network: "Stellar testnet",
  explorerBase: EXPLORER,
  keelId: deployment.keelId,
  keelNavId: deployment.keelNavId,
  demoFeedId: deployment.demoFeedId,
  pools: POOLS.map(({ id, name, usesKeel }) => ({ id, name, usesKeel })),
  assets,
  blend: {
    note: "Our own deployment of Blend v2, unmodified: these are the code hashes Blend publishes.",
    wasmHashes: BLEND_WASM,
  },
  etherfuseUrl: NAV_URL,
}));
