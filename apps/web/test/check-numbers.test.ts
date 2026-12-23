import { describe, expect, it } from "vitest";
import { readTyped } from "../lib/check-numbers";
import { sha256 } from "../lib/sha256";

const typed = (over: object = {}) => ({ market: "107", worth: "1.0525", marketHours: "", worthHours: "", ...over });

describe("reading typed numbers", () => {
  it("accepts prices the way people write them", () => {
    expect(readTyped(typed({ market: " $1,084.50 ", marketHours: "1.5" }))).toEqual({
      input: { marketUsd: "1084.50", navUsd: "1.0525", marketAgeSecs: 5_400, navAgeSecs: 0 },
    });
  });

  it.each(["", "abc", "0", "-1", "1,50", "1e5", "99999999999"])("refuses %j as a price", (market) => {
    expect(readTyped(typed({ market }))).toEqual({ problems: { market: expect.any(String) } });
  });

  it("names every field that's wrong", () => {
    const read = readTyped({ market: "", worth: "x", marketHours: "169", worthHours: "-1" });
    expect("problems" in read && Object.keys(read.problems).sort()).toEqual(["market", "marketHours", "worth", "worthHours"]);
  });
});

it("hashes text the way the server does", async () => {
  expect(await sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
