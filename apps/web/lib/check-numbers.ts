import { CheckInput } from "@keel/shared";
import type { z } from "zod";

/** What someone typed. The ages are in hours, and empty means just now. */
export type Typed = { market: string; worth: string; marketHours: string; worthHours: string };
export type Problems = Partial<Record<keyof Typed, string>>;

const MAX_HOURS = 168;

/** Accept a price the way people write it: "$1,084.50" is 1084.50. "1,50" stays wrong rather than becoming 150. */
function plain(s: string): string {
  const n = s.trim().replace(/^\$\s*/, "");
  return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n) ? n.replaceAll(",", "") : n;
}

function seconds(s: string): number | null {
  const n = s.trim();
  if (n === "") return 0;
  return /^\d+(\.\d+)?$/.test(n) && Number(n) <= MAX_HOURS ? Math.round(Number(n) * 3_600) : null;
}

/** Turn what was typed into a question for Keel, or say what's wrong with each field. */
export function readTyped(typed: Typed): { input: z.infer<typeof CheckInput> } | { problems: Problems } {
  const marketAgeSecs = seconds(typed.marketHours);
  const navAgeSecs = seconds(typed.worthHours);
  const parsed = CheckInput.safeParse({
    marketUsd: plain(typed.market), navUsd: plain(typed.worth),
    marketAgeSecs: marketAgeSecs ?? 0, navAgeSecs: navAgeSecs ?? 0,
  });
  const problems: Problems = {};
  for (const issue of parsed.error?.issues ?? []) {
    problems[issue.path[0] === "marketUsd" ? "market" : "worth"] ??= issue.message;
  }
  const hours = `Enter hours from 0 to ${MAX_HOURS}`;
  if (marketAgeSecs === null) problems.marketHours = hours;
  if (navAgeSecs === null) problems.worthHours = hours;
  return parsed.success && Object.keys(problems).length === 0 ? { input: parsed.data } : { problems };
}
