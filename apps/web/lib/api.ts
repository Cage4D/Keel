"use client";
import { ApiError, DemoRun, DemoState, LiveView, ReplayView, type ReplayWindow, type RunKind } from "@keel/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

/** An error the API explained. Its message is written for people. */
export class ApiProblem extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

async function call<T extends z.ZodType>(path: string, schema: T, init?: RequestInit): Promise<z.infer<T>> {
  const res = await fetch(`/api/v1${path}`, init).catch(() => {
    throw new ApiProblem("OFFLINE", "Couldn't reach Keel. Check your connection.");
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const problem = ApiError.safeParse(json);
    if (problem.success) throw new ApiProblem(problem.data.error.code, problem.data.error.message);
    throw new ApiProblem("INTERNAL", "Something went wrong on our side. Try again.");
  }
  return schema.parse((json as { data: unknown }).data);
}

export const useLive = () =>
  useQuery({ queryKey: ["live"], queryFn: () => call("/live", LiveView), refetchInterval: 60_000 });

export const useReplay = (window: ReplayWindow) =>
  useQuery({
    queryKey: ["replay", window],
    queryFn: () => call(`/replay?window=${window}`, ReplayView),
    staleTime: Infinity,
  });

export const useDemoState = () =>
  useQuery({
    queryKey: ["demo-state"],
    queryFn: () => call("/demo/state", DemoState),
    refetchInterval: (q) => (q.state.data?.activeRunId ? 3_000 : 15_000),
  });

export const useRuns = () =>
  useQuery({ queryKey: ["demo-runs"], queryFn: () => call("/demo/runs", z.array(DemoRun)), refetchInterval: 15_000 });

/** Follow one run while it goes on, ours or another visitor's. */
export const useRun = (id: string | null) =>
  useQuery({
    queryKey: ["demo-run", id],
    queryFn: () => call(`/demo/runs/${id}`, DemoRun),
    enabled: id !== null,
    refetchInterval: 1_500,
  });

export function useStartRun() {
  const client = useQueryClient();
  const refresh = () =>
    Promise.all(["demo-state", "demo-runs"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  return useMutation({
    mutationFn: (kind: RunKind) =>
      call("/demo/runs", DemoRun, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind }),
      }),
    // The run holds this request open, so look up its ID meanwhile to show each step as it lands.
    onMutate: () => void setTimeout(refresh, 700),
    onSettled: refresh,
  });
}
