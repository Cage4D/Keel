import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { db } from "./db";
import { RpcUnavailable } from "./stellar";

export class ApiFailure extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}

/** Wrap a handler: `{ data }` on success, `{ error }` with a plain message on failure. */
export function route<A extends unknown[]>(handler: (...args: A) => Promise<unknown>) {
  return async (...args: A): Promise<Response> => {
    try {
      const data = await handler(...args);
      return data instanceof Response ? data : NextResponse.json({ data });
    } catch (e) {
      const f = toFailure(e);
      return NextResponse.json(
        { error: { code: f.code, message: f.message, ...(f.details === undefined ? {} : { details: f.details }) } },
        { status: f.status },
      );
    }
  };
}

function toFailure(e: unknown): ApiFailure {
  if (e instanceof ApiFailure) return e;
  if (e instanceof RpcUnavailable) {
    return new ApiFailure(503, "RPC_UNAVAILABLE", "Stellar testnet isn't answering right now. Try again in a minute.");
  }
  console.error(e);
  return new ApiFailure(500, "INTERNAL", "Something went wrong on our side. Try again.");
}

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const json: unknown = await req.json().catch(() => undefined);
  if (typeof json !== "object" || json === null) throw new ApiFailure(400, "INVALID_INPUT", "Send a JSON object.");
  const parsed = schema.safeParse(json);
  if (parsed.success) return parsed.data;
  const [issue] = parsed.error.issues;
  const message = issue ? `${issue.path.join(".")}: ${issue.message}.` : "Check the request.";
  throw new ApiFailure(400, "INVALID_INPUT", message, parsed.error.issues);
}

export function limitParam(req: Request, fallback: number, max: number): number {
  const n = Number(new URL(req.url).searchParams.get("limit") ?? fallback);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
}

/** Count this caller's requests this minute. IPs are stored only as hashes. Without a database, nothing is counted. */
export async function throttle(req: Request, name: string, perMinute: number) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${name}:${createHash("sha256").update(ip).digest("hex")}`;
  const window = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateHit" ("key", "window", "count") VALUES (${key}, ${window}, 1)
    ON CONFLICT ("key", "window") DO UPDATE SET "count" = "RateHit"."count" + 1
    RETURNING "count"`.catch((e: unknown) => {
    console.error("Couldn't count requests:", e instanceof Error ? e.message : e);
    return [];
  });
  if (row && row.count > perMinute) {
    throw new ApiFailure(429, "TOO_MANY_REQUESTS", "That's a lot of requests. Try again in a minute.");
  }
}
