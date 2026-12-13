import {
  compile,
  metrics,
  reference,
  verify,
  type Data,
  type Entry,
  type Plan,
  type Scope,
} from "./query.ts";

export async function query(
  data: Data,
  plan: Plan,
  scope: Scope | undefined,
  signal: AbortSignal,
  progress?: (step: string) => void,
) {
  const sql = compile(plan, scope);
  const started = performance.now();
  const [duck, arrow] = await Promise.all([
    import("@duckdb/duckdb-wasm"),
    import("apache-arrow"),
  ]);
  signal.throwIfAborted();
  const url = (asset: string) =>
    new URL("/api/engine/" + asset + "?v=1.32.0", window.location.href).href;
  const worker = new Worker(url("duckdb-browser-mvp.worker.js"));
  const db = new duck.AsyncDuckDB(new duck.VoidLogger(), worker);
  let stop: () => void = () => {};
  const limit = new Promise<never>((_, reject) => {
    stop = () =>
      reject(
        Error(signal.aborted ? "查数已停止。" : "本地查询超过 20 秒，已停止。"),
      );
    signal.addEventListener("abort", stop, { once: true });
    worker.onerror = () => reject(Error("本地 DuckDB 载入失败，请刷新页面。"));
  });
  const timer = setTimeout(stop, 20000);
  async function execute() {
    await db.instantiate(url("duckdb-mvp.wasm"));
    await db.open({ maximumThreads: 1 });
    const conn = await db.connect();
    await conn.query("SET memory_limit='128MB'");
    await conn.query("SET enable_external_access=false");
    const c = data.columns;
    const rows = arrow.tableFromArrays({
      order_id: Int32Array.from(c.order_id),
      product_id: Int32Array.from(c.product_id),
      category_id: Int32Array.from(c.category_id),
      pay_day: Int32Array.from(c.pay_day),
      week_day: Int32Array.from(c.week_day),
      units: Int32Array.from(c.units),
      paid_cents: BigInt64Array.from(c.paid_cents, BigInt),
      refund_cents: BigInt64Array.from(c.refund_cents, BigInt),
    });
    await conn.insertArrowTable(rows, { name: "sales", create: true });
    progress?.("执行只读 SQL");
    const raw = await conn.query(sql);
    const keys = ["bucket", ...Object.keys(metrics)];
    const result = raw
      .toArray()
      .map(
        (row) =>
          Object.fromEntries(keys.map((k) => [k, Number(row[k])])) as Entry,
      );
    progress?.("核对分组、指标和顺序");
    verify(result, reference(data, plan, scope));
    await conn.close();
    return { sql, result, elapsed: Math.round(performance.now() - started) };
  }
  try {
    return await Promise.race([execute(), limit]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    worker.terminate();
  }
}
