export type Run = {
  at: number;
  source: "ask" | "query";
  outcome: "success" | "unsupported" | "error" | "cancelled" | "fallback";
  ms: number;
  calls: number;
  reported: number;
  input: number;
  output: number;
  cached: boolean;
  reason?: string;
};
export function summarize(runs: Run[]) {
  const sorted = runs
    .filter((r) => r.outcome !== "cancelled")
    .map((r) => r.ms)
    .sort((a, b) => a - b);
  const summary = {
    total: runs.length,
    success: 0,
    calls: 0,
    missing: 0,
    input: 0,
    output: 0,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0,
    hits: 0,
    queries: 0,
  };
  for (const r of runs) {
    if (r.outcome === "success") summary.success++;
    summary.calls += r.calls;
    summary.missing += Math.max(0, r.calls - r.reported);
    summary.input += r.input;
    summary.output += r.output;
    if (r.source === "query") {
      summary.queries++;
      if (r.cached) summary.hits++;
    }
  }
  return summary;
}
export function estimate(
  s: ReturnType<typeof summarize>,
  input: string,
  output: string,
) {
  const prices = [input.trim(), output.trim()];
  if (s.missing || prices.some((x) => !/^\d{1,9}(\.\d{1,8})?$/.test(x)))
    return null;
  return (Number(input) * s.input + Number(output) * s.output) / 1e6;
}
