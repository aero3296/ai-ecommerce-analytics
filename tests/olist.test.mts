import test from "node:test";
import assert from "node:assert/strict";
import rows from "../lib/olist.json" with { type: "json" };
test("Olist 按购买月份与州唯一归组，已送达订单、拆分支付与评分合计匹配原始表", () => {
  assert.equal(rows.length, 555);
  assert.equal(new Set(rows.map((r) => r.month + r.state)).size, 555);
  const keys = [
    "orders",
    "late",
    "paid",
    "days",
    "lateRated",
    "onTimeRated",
  ] as const;
  assert.deepEqual(
    keys.map((key) => rows.reduce((n, r) => n + r[key], 0)),
    [96469, 6533, 1542108285, 1205516, 6380, 89443],
  );
  for (const r of rows) {
    assert(r.lateRated <= r.late && r.onTimeRated <= r.orders - r.late);
    assert(r.lateStars >= r.lateRated && r.lateStars <= r.lateRated * 5);
    assert(
      r.onTimeStars >= r.onTimeRated && r.onTimeStars <= r.onTimeRated * 5,
    );
  }
});
