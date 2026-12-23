"use client";
import { ATTACK_PRICE } from "@keel/shared";
import { useDemoState } from "@/lib/api";
import { dollars, price, whole } from "@/lib/format";
import { ErrorState, Waiting } from "./bits";

/** The same collateral at its real worth and at the fake price. */
export function Counter({ collateralFactor }: { collateralFactor: number }) {
  const { data, isError, refetch } = useDemoState();
  if (!data && isError) {
    return (
      <ErrorState message="Stellar testnet isn't answering right now. Try again in a minute." onRetry={() => void refetch()} />
    );
  }

  const collateral = data && Number(data.pools[1].adaCollateral);
  const column = (at: string | undefined) => {
    const value = collateral !== undefined && at ? collateral * Number(at) : null;
    return {
      price: at && price(at),
      worth: value !== null && dollars(value),
      limit: value !== null && dollars(value * collateralFactor),
    };
  };
  const real = column(data?.navUsd);
  const fake = column(data && ATTACK_PRICE);
  const rows = [
    ["One USTRY", real.price, fake.price],
    ["Ada's collateral", real.worth, fake.worth],
    ["Ada can borrow up to", real.limit, fake.limit],
  ] as const;
  return (
    <>
      <table className="compare">
        <caption className="sr">Ada&apos;s collateral at its real worth and at the fake price</caption>
        <thead>
          <tr><td /><th scope="col">What it&apos;s worth</th><th scope="col">Fake price</th></tr>
        </thead>
        <tbody>
          {rows.map(([name, a, b], i) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{a || <Waiting />}</td>
              <td>{!b ? <Waiting /> : i === 0 ? <mark>{b}</mark> : b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {collateral ? `Both columns are the same ${whole(collateral)} Demo USTRY. ` : ""}
        Nothing about the collateral changed. Only the price did.
      </p>
    </>
  );
}
