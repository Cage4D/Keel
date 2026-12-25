import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// These tests write to the database, so they only ever run against a test one.
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const { parseEtherfuse } = await import("../lib/server/etherfuse");
const { body, route } = await import("../lib/server/http");
const { needsReset } = await import("../lib/server/demo");
const { replayView } = await import("../lib/server/replay");
const { ReplayView, CheckInput, StartRun } = await import("@keel/shared");

const etherfuse = (over: object = {}) =>
  JSON.stringify({
    bond_symbol: "USTRY",
    bond_cost_in_usd: "1.084550",
    current_basis_points: 365,
    current_time: "2026-12-23T19:28:59.987152683+00:00",
    sources: {
      a: { bond_cost_in_usd: "1.084550", updated_at: 1_798_054_099 },
      b: { bond_cost_in_usd: "1.084550", updated_at: 1_798_054_119 },
      newer: { bond_cost_in_usd: "1.2", updated_at: 1_798_054_130 },
    },
    ...over,
  });

describe("reading Etherfuse", () => {
  it("keeps the exact body and its sha256", () => {
    const r = parseEtherfuse(etherfuse());
    expect(r).toMatchObject({ nav: 108_455_000_000_000n, basisPoints: 365, body: etherfuse() });
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.sourceTime.toISOString()).toBe("2026-12-23T19:28:39.000Z");
  });

  it.each([
    ["no value", { bond_cost_in_usd: undefined }],
    ["a value that's too low", { bond_cost_in_usd: "0.49" }],
    ["a value that's too high", { bond_cost_in_usd: "107" }],
    ["another bond", { bond_symbol: "CETES" }],
    ["no update time", { sources: undefined }],
    ["no source with its value", { sources: { a: { bond_cost_in_usd: "1.2", updated_at: 1_798_054_099 } } }],
    ["no rate", { current_basis_points: undefined }],
  ])("rejects %s", (_name, over) => {
    expect(() => parseEtherfuse(etherfuse(over))).toThrow();
  });

  it("reads the issuer's other bonds within their own range", () => {
    const cetes = { symbol: "CETES", url: "", min: "0.02", max: "0.2" };
    const body = (value: string) =>
      etherfuse({ bond_symbol: "CETES", bond_cost_in_usd: value, sources: { a: { bond_cost_in_usd: value, updated_at: 1_798_054_099 } } });
    expect(parseEtherfuse(body("0.060406"), cetes).navUsd).toBe("0.060406");
    expect(() => parseEtherfuse(body("1.08"), cetes)).toThrow();
    // Etherfuse rounds its sources differently from the value itself.
    const source = (value: string) => ({ sources: { a: { bond_cost_in_usd: value, updated_at: 1_798_054_099 } } });
    expect(parseEtherfuse(etherfuse(source("1.084551"))).navUsd).toBe("1.084550");
    expect(() => parseEtherfuse(etherfuse(source("1.084552")))).toThrow();
    expect(() => parseEtherfuse(etherfuse(), cetes)).toThrow();
  });
});

describe("replay view", () => {
  it.each(["night", "30d"] as const)("%s matches the shared schema", (window) => {
    expect(ReplayView.parse(replayView(window)).points.length).toBeGreaterThan(0);
  });
  it("shows the attack on the night, and only normal days in the 30 days", () => {
    expect(replayView("night").points.filter((p) => p.isAttack)).toHaveLength(1);
    expect(replayView("30d").points.some((p) => p.isAttack)).toBe(false);
    expect(replayView("30d").points).toHaveLength(replayView("30d").summary.totalPoints);
  });
});

describe("resetting the demo", () => {
  const demo = (feedPushed: boolean, debtA: string) =>
    ({ feedPushed, pools: [{ adaDebt: debtA }, { adaDebt: "0" }] }) as Parameters<typeof needsReset>[0];

  it("is needed for a fake price or a loan nobody repaid", () => {
    expect(needsReset(demo(false, "0"))).toBe(false);
    expect(needsReset(demo(true, "0"))).toBe(true);
    // A reset that died after restoring the price, before repaying.
    expect(needsReset(demo(false, "1000196.88"))).toBe(true);
  });
});

describe("request checks", () => {
  it("accepts plain numbers and refuses everything else", () => {
    expect(CheckInput.parse({ marketUsd: "107", navUsd: "1.0845" })).toMatchObject({ marketAgeSecs: 0 });
    for (const bad of ["0", "-1", "1e5", "", "abc", "99999999999", "1.123456789012345"]) {
      expect(CheckInput.safeParse({ marketUsd: bad, navUsd: "1" }).success, bad).toBe(false);
    }
    expect(CheckInput.safeParse({ marketUsd: "1", navUsd: "1", navAgeSecs: 604_801 }).success).toBe(false);
    expect(StartRun.safeParse({ kind: "DRAIN" }).success).toBe(false);
  });

  const post = (text: string) => new Request("http://test", { method: "POST", body: text });
  const answer = async (text: string, schema: Parameters<typeof body>[1]) => {
    const res = await route(async () => body(post(text), schema))();
    return [res.status, (await res.json()).error?.message];
  };
  it.each([
    ["", "Send a JSON object."],
    ["not json", "Send a JSON object."],
    ['{"navUsd":"1"}', 'marketUsd: Send the price as text, like "1.0845".'],
    ['{"marketUsd":107,"navUsd":"1"}', 'marketUsd: Send the price as text, like "1.0845".'],
    ['{"marketUsd":"999999999999","navUsd":"1"}', "marketUsd: Enter a number above 0, up to 1,000,000,000."],
    ['{"marketUsd":"1.123456789012345","navUsd":"1"}', "marketUsd: Use up to 14 decimal places."],
  ])("says what's wrong with %j", async (text, message) => {
    expect(await answer(text, CheckInput)).toEqual([400, message]);
  });
  it("says which demo steps there are", async () => {
    expect(await answer("{}", StartRun)).toEqual([400, "kind: Send PUSH, BORROW or RESET."]);
  });
});

describe.skipIf(!url)("with a database", async () => {
  const { claim, holder, release } = await import("../lib/server/lock");
  const { throttle } = await import("../lib/server/http");
  const { getRun, runView } = await import("../lib/server/demo");
  const { db } = await import("../lib/server/db");
  const name = `test-${randomUUID()}`;
  const ip = randomUUID();

  beforeAll(() => db.$connect());
  afterAll(async () => {
    await db.lock.deleteMany({ where: { name } });
    await db.rateHit.deleteMany({ where: { key: { startsWith: name } } });
    await db.$disconnect();
  });

  it("gives the lock to exactly one of many callers", async () => {
    const ids = Array.from({ length: 12 }, () => randomUUID());
    const won = await Promise.all(ids.map((id) => claim(name, id, 30)));
    expect(won.filter(Boolean)).toHaveLength(1);
    const winner = ids[won.indexOf(true)]!;
    expect(await holder(name)).toBe(winner);

    await release(name, "someone-else");
    expect(await holder(name)).toBe(winner);
    await release(name, winner);
    expect(await holder(name)).toBeNull();
  });

  it("lets go of a lock whose owner died", async () => {
    expect(await claim(name, "dead", -1)).toBe(true);
    expect(await holder(name)).toBeNull();
    expect(await claim(name, "next", 30)).toBe(true);
  });

  it("stops a caller after the limit and answers with a plain message", async () => {
    const req = () => new Request("http://test", { headers: { "x-forwarded-for": ip } });
    const limited = route(async (r: Request) => throttle(r, name, 3));
    const codes = [];
    // Hold the clock still, so a new minute can't start halfway through.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    for (let i = 0; i < 4; i++) codes.push((await limited(req())).status);
    vi.useRealTimers();
    expect(codes).toEqual([200, 200, 200, 429]);
    const hits = await db.rateHit.findMany({ where: { key: { startsWith: `${name}:` } } });
    expect(hits.some((h) => h.key.includes(ip))).toBe(false);
  });

  it("answers 404 for a run that doesn't exist", async () => {
    const res = await route(() => getRun("nope"))();
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("shows a run as failed once its function is gone", () => {
    const row = {
      id: "r1", kind: "PUSH", status: "RUNNING", steps: [], result: null, createdAt: new Date(), finishedAt: null,
    } as const;
    expect(runView({ ...row, steps: [] }, "r1").status).toBe("RUNNING");
    expect(runView({ ...row, steps: [] }, null).status).toBe("FAILED");
  });
});
