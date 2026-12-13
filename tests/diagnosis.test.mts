import { test } from "node:test";
import assert from "node:assert/strict";
import { demoSales, readSales, sample, analyze } from "../lib/sales.ts";
import { diagnose } from "../lib/diagnosis.ts";

test("14 天诊断两种拆解、品类及单品均与净销售额差额一致", () => {
  const result = diagnose(analyze(demoSales(), 14));
  assert.deepEqual(
    result.alerts.map((a) => a.kind),
    ["sales", "rate"],
  );
  const b = result.bridge!;
  assert.equal(b.paid, -576300);
  assert.equal(b.refundImpact, -217100);
  assert.equal(b.volume! + b.basket!, -793400);
  for (const rows of [result.products, result.categories])
    assert.equal(
      rows.reduce((s, x) => s + x.delta, 0),
      -793400,
    );
  assert.equal(result.products[0].name, "舒缓精华乳");
});
test("没有上期时不做环比，新增与停销商品独立核算，样本不足不告警", () => {
  const rows = readSales(sample);
  assert.equal(diagnose(analyze(rows, 7)).bridge, null);
  const d = diagnose(analyze(rows, 1));
  assert.equal(d.alerts.length, 0);
  assert.deepEqual(
    d.products.map((x) => x.delta),
    [-19900, -4000, 16000],
  );
  const r = analyze(rows, 1);
  const noOrders = {
    net: 0,
    avg: 0,
    rate: 0,
    count: 0,
    refund: 0,
    returns: 0,
    qty: 0,
  };
  assert.equal(diagnose({ ...r, prior: noOrders }).bridge?.volume, null);
});
test("历史七天要求连续足量，剔除零基数，识别单日异常", () => {
  const r = analyze(demoSales(), 8);
  r.trend.forEach((t) => {
    t.count = 10;
    t.net = 10000;
  });
  r.trend[7].net = 13000;
  assert.equal(diagnose(r).alerts.find((a) => a.kind === "day")?.day, r.end);
  r.trend[0].count = 9;
  assert(!diagnose(r).alerts.some((a) => a.kind === "day"));
  r.trend.forEach((t) => {
    t.count = 10;
    t.net = 0;
  });
  r.trend[7].net = 13000;
  assert(!diagnose(r).alerts.some((a) => a.kind === "day"));
});
test("退款率恰好提高一个百分点触发预警，不使用显示值做判断", () => {
  const r = analyze(demoSales(), 14);
  const check = (count: number) =>
    diagnose({
      ...r,
      now: { ...r.now, count, returns: 1, rate: 100 / count },
      prior: { ...r.prior!, count: 100, returns: 0, rate: 0 },
    }).alerts.some((x) => x.kind === "rate");
  assert(check(100));
  assert(!check(101));
});
