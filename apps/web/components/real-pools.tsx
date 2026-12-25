"use client";
import type { MainnetBond, MainnetPool } from "@keel/shared";
import { useMainnet, whyFailed } from "@/lib/api";
import { dayClock, price } from "@/lib/format";
import { MAINNET_VERSIONS, mainnetContract } from "@/lib/links";
import { ErrorState, SourceLink, Verdict } from "./bits";

/** The prices real Blend pools use for these bonds, and what Keel says about each. Read-only. */
export function RealPools() {
  const { data, isError, error, refetch } = useMainnet();
  if (!data && isError) return <ErrorState message={whyFailed(error)} onRetry={() => void refetch()} />;
  if (!data) {
    return <div className="real"><p className="doing" role="status"><i aria-hidden />Reading the pools on Stellar mainnet…</p></div>;
  }

  const bonds = data.pools.flatMap((p) => p.bonds);
  const asked = bonds.filter((b) => b.verdict);
  const which = asked.length === bonds.length ? "" : " we could check";
  const accepted = asked.filter((b) => b.verdict?.decision === "ACCEPTED").length;
  const missed = data.pools.filter((p) => p.open === null).map((p) => p.name);
  const noneOpen = data.pools.every((p) => p.open === false);
  return (
    <div className="real">
      <table>
        <caption className="sr">Bond prices in real Blend pools, and Keel&apos;s decision on each</caption>
        <thead>
          <tr>
            <th scope="col">Pool and bond</th><th scope="col">Price the pool uses</th>
            <th scope="col">What it&apos;s worth</th><th scope="col">Keel&apos;s verdict</th>
          </tr>
        </thead>
        <tbody>
          {data.pools.flatMap((pool) => pool.bonds.map((bond) => <Row key={pool.id + bond.symbol} pool={pool} bond={bond} />))}
        </tbody>
      </table>
      {asked.length > 0 && (
        <p>
          <b>{accepted === asked.length ? `Keel accepts all ${asked.length} prices${which}.` : `Keel accepts ${accepted} of the ${asked.length} prices${which}.`}</b>{" "}
          {noneOpen && "None of these pools takes new loans right now. "}
          Blend&apos;s newer release,{" "}
          <SourceLink href={MAINNET_VERSIONS}>v2.1</SourceLink>, runs the same pool code. A pool picks its price source when
          it&apos;s created, so a new one could use Keel from the start. Keel is only on Stellar&apos;s test network today.
        </p>
      )}
      <p className="s">
        Read at {dayClock(data.readAt)} UTC. We only read these pools: they aren&apos;t ours, and they don&apos;t use Keel.
        CETES and TESOURO are Mexican and Brazilian bonds, so their dollar values also move with the exchange rate.
        {missed.length > 0 && ` Couldn't read ${missed.join(" or ")} this time.`}
      </p>
    </div>
  );
}

const Row = ({ pool, bond }: { pool: MainnetPool; bond: MainnetBond }) => (
  <tr>
    <th scope="row"><SourceLink href={mainnetContract(pool.id)}>{pool.name}</SourceLink>, {bond.symbol}</th>
    <td className="num" data-name="Price the pool uses">{bond.priceUsd ? price(bond.priceUsd) : "No price"}</td>
    <td className="num" data-name="What it's worth">{bond.worthUsd ? price(bond.worthUsd) : "—"}</td>
    <td className="says">{bond.verdict ? <Verdict verdict={bond.verdict} /> : "—"}</td>
  </tr>
);
