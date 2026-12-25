import { describe, expect, it } from "vitest";
import { ago, gapText, price, tradeSize } from "../lib/format";
import { advance, captionAt, SPAN } from "../lib/replay-story";
import { replayView } from "../lib/server/replay";

const night = replayView("night");
const attackAt = Date.parse(night.summary.attackAt);
const at = (time: string) => captionAt(night, Date.parse(`2026-02-22T${time}Z`));

describe("the replay player", () => {
  it("stops at the attack, then plays on to the end", () => {
    const [start, end] = SPAN.night;
    expect(advance("night", attackAt, start, 1, 10)).toEqual({ cursor: start + 600_000, stop: false });
    expect(advance("night", attackAt, start, 60, 100)).toEqual({ cursor: attackAt, stop: true });
    expect(advance("night", attackAt, attackAt, 1, 1).stop).toBe(false);
    expect(advance("night", attackAt, attackAt, 60, 100)).toEqual({ cursor: end, stop: true });
  });

  it("doesn't stop inside the 30 normal days", () => {
    expect(advance("30d", attackAt, SPAN["30d"][0], 60, 100)).toEqual({ cursor: SPAN["30d"][1], stop: true });
  });

  it("says what happened at each moment", () => {
    expect(captionAt(night, SPAN.night[0]).text).toBe("23:00 UTC. No trades yet.");
    expect(at("00:07:00")).toEqual({ text: "00:06 UTC. A $0.03 trade at $1.0574. Keel accepts it.", refused: undefined });
    const attack = {
      text: "00:10 UTC. One $5.35 trade pushes the price to $106.74. Keel refuses it.",
      refused: "Refused: 100× above what the bond is worth",
    };
    expect(at("00:10:21")).toEqual(attack);
    expect(at("00:22:30").text).toContain("The attacker borrows 1,000,196.70 USDC");
    // At the end, the attack is what stays on screen.
    expect(at("01:00:00")).toEqual(attack);
  });
});

describe("numbers", () => {
  it("keeps prices, tiny trades and ages readable", () => {
    expect([price("1.08455200000000"), price("106.73729999"), price("107")]).toEqual(["$1.0846", "$106.74", "$107"]);
    expect([tradeSize("5.3475699"), tradeSize("0.0000010"), tradeSize("100324.15")]).toEqual(["$5.35", "$0.000001", "$100,324.15"]);
    expect([ago(5), ago(60), ago(7_300), ago(200_000)]).toEqual(["just now", "1 minute ago", "2 hours ago", "2 days ago"]);
  });

  it("holds up at the extremes", () => {
    expect([price("12345678.123456789"), price("0.00000012"), price("0")]).toEqual(["$12,345,678.12", "$0.00000012", "$0"]);
    expect([gapText(0.02), gapText(-3.4), gapText(0), gapText(10041.33), gapText(1138318985.24)]).toEqual([
      "0.02% above what it's worth", "3.4% below what it's worth",
      "The same as what it's worth", "10,041.33% above what it's worth", "Over 100,000% above what it's worth",
    ]);
  });
});
