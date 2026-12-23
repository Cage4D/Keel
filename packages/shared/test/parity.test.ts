import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateNav, parseUnits, REFUSALS, type ReplayPoint, type ReplaySummary } from "../src";

const ROOT = path.join(import.meta.dirname, "../../..");
const readText = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

/** The same file is checked against the Rust rule in contracts/keel/src/test.rs. */
describe("the TypeScript rule and the contract agree", () => {
  const rows = readText("contracts/keel/testdata/parity.csv").trim().split("\n").slice(1);

  it.each(rows)("%s", (row) => {
    const [market, marketTs, nav, navTs, bandBps, maxMarketAge, maxNavAge, now, accepted, gapBps, refusal] =
      row.split(",") as string[];
    const v = evaluateNav({
      market: BigInt(market!),
      marketTs: Number(marketTs),
      nav: BigInt(nav!),
      navTs: Number(navTs),
      bandBps: Number(bandBps),
      maxMarketAgeSecs: Number(maxMarketAge),
      maxNavAgeSecs: Number(maxNavAge),
      now: Number(now),
    });
    expect(v.accepted).toBe(accepted === "1");
    expect(v.gapBps).toBe(gapBps === "" ? null : Number(gapBps));
    expect(v.refusal ? REFUSALS.indexOf(v.refusal) + 1 : 0).toBe(Number(refusal));
  });
});

describe("22 February replay", () => {
  const { summary, points } = JSON.parse(readText("data/replay/result.json")) as {
    summary: ReplaySummary;
    points: ReplayPoint[];
  };

  it("matches the contract's decision on every real trade", () => {
    const different = points.filter((p) => {
      const at = Date.parse(p.at) / 1000;
      const v = evaluateNav({
        market: parseUnits(p.marketUsd),
        nav: parseUnits(p.navUsd),
        marketTs: at,
        navTs: at,
        now: at,
        bandBps: summary.bandPct * 100,
        maxMarketAgeSecs: 0,
        maxNavAgeSecs: 0,
      });
      return (
        v.accepted !== (p.decision === "ACCEPTED") || v.refusal !== p.refusal || (v.gapBps ?? 0) / 100 !== p.gapPct
      );
    });
    expect(points.length).toBeGreaterThan(5_000);
    expect(different).toEqual([]);
  });

  it("refuses the attack trade", () => {
    const attack = points.filter((p) => p.isAttack);
    expect(attack).toHaveLength(1);
    expect(attack[0]).toMatchObject({ at: "2026-02-22T00:10:21Z", decision: "REFUSED", refusal: "ABOVE_BAND" });
  });

  it("never accepts a price above the band", () => {
    for (const p of points.filter((x) => x.decision === "ACCEPTED")) {
      expect(parseUnits(p.marketUsd) * 100n <= parseUnits(p.navUsd) * BigInt(100 + summary.bandPct)).toBe(true);
    }
  });

  it("has a summary that matches its own points", () => {
    const normal = points.filter((p) => p.at < "2026-02-22T00:00:00Z");
    expect(summary.totalPoints).toBe(normal.length);
    expect(summary.refusedNormal).toBe(normal.filter((p) => p.decision === "REFUSED").length);
  });
});
