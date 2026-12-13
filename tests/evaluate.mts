import { createRequire } from "node:module";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";
import { cases } from "./cases.mts";
import { analyze, demoSales } from "../lib/sales.ts";
import {
  checkPlan,
  compile,
  dataset,
  metrics,
  reference,
  verify,
  type Entry,
  type Plan,
} from "../lib/query.ts";

const require = createRequire(import.meta.url);
const duck = require("@duckdb/duckdb-wasm/blocking"),
  arrow = require("apache-arrow");
const live = process.argv.includes("--live");
// One-based IDs in the reviewed corpus. Smoke covers all 8 metrics + 3 refusals.
const smoke = [9, 24, 50, 13, 15, 25, 34, 44, 46, 47, 55];
const suite = process.argv.includes("--smoke")
  ? smoke.map((i) => cases[i - 1])
  : cases;
const skip = Number(
  process.argv.find((s) => s.startsWith("--skip="))?.split("=")[1] ?? 0,
);
assert(Number.isInteger(skip) && skip >= 0 && skip < suite.length);
const size = Number(
  process.argv.find((s) => s.startsWith("--limit="))?.split("=")[1] ??
    (live && !process.argv.includes("--smoke")
      ? Math.min(3, suite.length - skip)
      : suite.length - skip),
);
assert(Number.isInteger(size) && size > 0 && skip + size <= suite.length);
const window = { start: "2026-11-01", end: "2026-11-30" };
const data = dataset(analyze(demoSales(), 30).selected);
const folder = path.dirname(require.resolve("@duckdb/duckdb-wasm/blocking"));
const db = await duck.createDuckDB(
  { mvp: { mainModule: path.join(folder, "duckdb-mvp.wasm"), mainWorker: "" } },
  new duck.VoidLogger(),
  duck.NODE_RUNTIME,
);
await db.instantiate();
db.open({ maximumThreads: 1 });
const conn = db.connect();
conn.query("SET enable_external_access=false");
const arrays = Object.fromEntries(
  Object.entries(data.columns).map(([k, v]) => [
    k,
    k.endsWith("_cents") ? BigInt64Array.from(v, BigInt) : Int32Array.from(v),
  ]),
);
conn.insertArrowTable(arrow.tableFromArrays(arrays), {
  name: "sales",
  create: true,
});
const timings: number[] = [],
  failures: string[] = [];
let exact = 0,
  executed = 0,
  matched = 0,
  refused = 0,
  input = 0,
  output = 0,
  unreported = 0,
  calls = 0,
  supported = 0,
  unsupported = 0;
function execute(plan: Plan) {
  const rows = conn
    .query(compile(plan))
    .toArray()
    .map(
      (row: Record<string, unknown>) =>
        Object.fromEntries(
          ["bucket", ...Object.keys(metrics)].map((k) => [k, Number(row[k])]),
        ) as Entry,
    );
  verify(rows, reference(data, plan));
  return rows;
}
assert.equal(new Set(cases.map((c) => c.question)).size, cases.length);
for (const { question, expected } of suite.slice(skip, skip + size)) {
  const id = cases.findIndex((c) => c.question === question) + 1;
  const start = performance.now();
  if (expected) supported++;
  else if (live) unsupported++;
  else continue;
  try {
    let plan = expected;
    if (live) {
      const res = await fetch("http://127.0.0.1:3000/api/query", {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...window, question }),
        signal: AbortSignal.timeout(30000),
      });
      const body = await res.json();
      if (body.usage) {
        const u = body.usage;
        calls += u.calls;
        input += u.input;
        output += u.output;
        unreported += u.calls - u.reported;
      }
      if (!expected && res.status === 422 && body.unsupported) {
        refused++;
        continue;
      }
      if (!res.ok || !expected) throw Error("意外响应 " + res.status);
      plan = body.plan;
      if (!isDeepStrictEqual(plan, expected))
        console.log(
          "字段差异",
          id,
          Object.keys(expected).filter(
            (k) => expected[k as keyof Plan] !== body.plan?.[k],
          ),
        );
    }
    const valid = checkPlan(plan, window.start, window.end);
    if (!expected) throw Error("未拒答");
    const equal = isDeepStrictEqual(valid, expected);
    if (equal) exact++;
    const actual = execute(valid);
    executed++;
    verify(actual, reference(data, expected));
    if (valid.group !== expected.group || valid.metric !== expected.metric)
      throw Error("分组或指标不同");
    matched++;
    if (!equal) throw Error("计划字段不同");
  } catch (e) {
    failures.push(question + " · " + (e as Error).message.slice(0, 90));
  } finally {
    timings.push(performance.now() - start);
    if (live)
      console.log(
        "#" + id,
        Math.round(timings.at(-1)!) + "ms",
        failures.at(-1)?.startsWith(question) ? "需要复核" : "通过",
      );
  }
  if (live && failures.length >= 2 && executed + refused === 0) break;
}
conn.close();
timings.sort((a, b) => a - b);
const pct = (n: number, d: number) =>
  d ? n + "/" + d + " (" + ((100 * n) / d).toFixed(1) + "%)" : "未测";
const costIn = Number(process.env.EVAL_INPUT_PER_MILLION),
  costOut = Number(process.env.EVAL_OUTPUT_PER_MILLION);
console.log({
  mode: live ? "真实接口" : "离线执行标准计划，未测模型",
  planExact: live ? pct(exact, supported) : "未测",
  executedAndVerified: pct(executed, supported),
  correctResults: pct(matched, supported),
  refusal: pct(refused, unsupported),
  avgMs: +(timings.reduce((a, b) => a + b, 0) / timings.length).toFixed(2),
  p95Ms: +timings[Math.ceil(timings.length * 0.95) - 1].toFixed(2),
  calls,
  input,
  output,
  unreported,
  estimatedCost:
    live && !unreported && Number.isFinite(costIn + costOut)
      ? (input * costIn + output * costOut) / 1e6
      : undefined,
  failures,
});
if (failures.length) process.exitCode = 1;
