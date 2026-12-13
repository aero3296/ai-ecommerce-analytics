import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, estimate, type Run } from "../lib/monitor.ts";
const base: Run = {
  at: 1,
  ms: 5,
  source: "query",
  outcome: "success",
  cached: false,
  calls: 1,
  reported: 1,
  input: 22,
  output: 8,
};
test("P95 使用最近秩，离线空集不虚构费用", () => {
  assert.equal(summarize([]).p95, 0);
  assert.equal(estimate(summarize([]), "", "1"), null);
  const s = summarize(
    Array.from({ length: 20 }, (_, i) => ({ ...base, ms: 20 - i })),
  );
  assert.equal(s.p95, 19);
  assert.equal(estimate(s, "1.5", "2"), 0.00098);
});
test("一次提问可含多次调用，复用不增加模型用量，缺失值不可按零费用估算", () => {
  const s = summarize([
    base,
    { ...base, outcome: "fallback", source: "ask", calls: 2 },
    { ...base, cached: true, calls: 0, reported: 0, input: 0, output: 0 },
  ]);
  assert.deepEqual(s, {
    total: 3,
    calls: 3,
    queries: 2,
    hits: 1,
    input: 44,
    output: 16,
    missing: 1,
    p95: 5,
    success: 2,
  });
  assert.equal(estimate(s, "1", "2"), null);
});
test("停止的请求保留已发生调用，但不影响已完成延迟分位数", () => {
  const s = summarize([base, { ...base, ms: 10000, outcome: "cancelled" }]);
  assert.equal(s.p95, 5);
  assert.equal(s.calls, 2);
});
