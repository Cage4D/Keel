/** Every price on-chain is a USD value with 14 decimals. */
export const PRICE_DECIMALS = 14;

/** "1.0845" → 108450000000000n. Extra decimals are cut, not rounded. */
export function parseUnits(value: string, decimals = PRICE_DECIMALS): bigint {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!m) throw new Error(`Not a decimal number: ${value}`);
  const [, sign, whole = "0", frac = ""] = m;
  const units = BigInt(whole + frac.slice(0, decimals).padEnd(decimals, "0"));
  return sign ? -units : units;
}

/** 108450000000000n → "1.0845". */
export function formatUnits(units: bigint, decimals = PRICE_DECIMALS): string {
  const digits = (units < 0n ? -units : units).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const frac = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return `${units < 0n ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}
