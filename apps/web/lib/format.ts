/** Prices travel as decimal strings. Every number the page shows goes through here. */
type Decimal = string | number;

const format = (n: Decimal, options: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat("en-US", options).format(n as Intl.StringNumericLiteral);

/** A price per token: $1.0846, $106.74, $107. One too small for four decimals keeps its first digits. */
export function price(n: Decimal): string {
  const v = Number(n);
  if (Number.isInteger(v)) return `$${format(n, { maximumFractionDigits: 0 })}`;
  if (Math.abs(v) < 0.0001) return `$${format(n, { maximumSignificantDigits: 2 })}`;
  const digits = v >= 10 ? 2 : 4;
  return `$${format(n, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** The size of a trade. Many are far below a cent, so those keep their first real digit. */
export function tradeSize(n: Decimal): string {
  return Number(n) >= 0.01 || Number(n) === 0
    ? `$${amount(n)}`
    : `$${format(n, { maximumSignificantDigits: 1 })}`;
}

export const amount = (n: Decimal) => format(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const whole = (n: Decimal) => format(n, { maximumFractionDigits: 0 });
export const dollars = (n: Decimal) => `$${whole(n)}`;

/** How far a price is from what the bond is worth. */
export const gapText = (pct: number) =>
  pct === 0 ? "The same as what it's worth"
    : pct > 100_000 ? "Over 100,000% above what it's worth"
    : `${format(Math.abs(pct), { maximumFractionDigits: 2 })}% ${pct < 0 ? "below" : "above"} what it's worth`;

export function ago(secs: number): string {
  if (secs < 60) return "just now";
  const [size, unit] = secs < 3_600 ? [60, "minute"] : secs < 86_400 ? [3_600, "hour"] : [86_400, "day"];
  const count = Math.floor(secs / (size as number));
  return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}

const inUtc = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hourCycle: "h23", ...options });
  return (at: string | number) => f.format(new Date(at));
};
export const clock = inUtc({ hour: "2-digit", minute: "2-digit" });
export const clockSecs = inUtc({ hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const day = inUtc({ day: "numeric", month: "short" });
export const dayClock = inUtc({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
