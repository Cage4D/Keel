import { describe, expect, it } from "vitest";
import { describeVerdict, evaluateNav, formatUnits, parseUnits } from "../src";

const rule = { bandBps: 300, maxMarketAgeSecs: 86_400, maxNavAgeSecs: 86_400 };
const NOW = 1_800_000_000;
const run = (market: string, nav = "1.0845", over = {}) =>
  evaluateNav({ market: parseUnits(market), nav: parseUnits(nav), marketTs: NOW, navTs: NOW, now: NOW, ...rule, ...over });

describe("units", () => {
  it("round-trips decimals", () => {
    for (const s of ["0", "1.0845", "107", "0.00000000000001", "-3.5"]) expect(formatUnits(parseUnits(s))).toBe(s);
  });
  it("cuts extra decimals and rejects junk", () => {
    expect(parseUnits("1.19", 1)).toBe(11n);
    expect(() => parseUnits("1e5")).toThrow();
    expect(() => parseUnits("")).toThrow();
  });
});

describe("evaluateNav", () => {
  it("accepts inside the band and at its edges", () => {
    expect(run("1.03", "1").accepted).toBe(true);
    expect(run("0.97", "1").accepted).toBe(true);
    expect(run("1.03000000000001", "1").refusal).toBe("ABOVE_BAND");
    expect(run("0.96999999999999", "1").refusal).toBe("BELOW_BAND");
  });
  it("refuses the attack price", () => {
    const v = run("107");
    expect(v).toMatchObject({ accepted: false, price: null, refusal: "ABOVE_BAND" });
    expect(describeVerdict(v, 300)).toBe("Refused: 98× above what the bond is worth");
    expect(describeVerdict(run("12345678", "1"), 300)).toBe("Refused: over 1,000× above what the bond is worth");
  });
  it("refuses old inputs, the bond's value first", () => {
    expect(run("1.0845", "1.0845", { marketTs: NOW - 86_401 }).refusal).toBe("MARKET_STALE");
    expect(run("1.0845", "1.0845", { marketTs: 0, navTs: 0 }).refusal).toBe("NAV_STALE");
  });
  it("explains small gaps as a percentage", () => {
    expect(describeVerdict(run("1.10", "1"), 300)).toBe("Refused: 10.0% above what the bond is worth");
    expect(describeVerdict(run("0.5", "1"), 300)).toBe("Refused: 50.0% below what the bond is worth");
    expect(describeVerdict(run("1.0308999", "1"), 300)).toBe("Refused: 3.1% above what the bond is worth");
    expect(describeVerdict(run("1", "1"), 300)).toBe("Accepted: within 3% of what it's worth");
  });
});
