import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readSales,
  plottedValue,
  sample,
  totals,
  analyze,
  change,
  demoSales,
} from "../lib/sales.ts";

test("一单多商品、部分退款、去重客单价", () => {
  const rows = readSales("\uFEFF" + sample);
  assert.deepEqual(totals(rows), {
    net: 39900,
    count: 2,
    qty: 4,
    refund: 1000,
    returns: 1,
    avg: 19950,
    rate: 50,
  });
  assert.equal(analyze(rows, 0).items.length, 3);
});
test("金额以分累计，同一订单多笔退款只记一笔退款订单", () => {
  const rows = readSales(
    sample.replace("199,0", "0.30,0.1").replace("50,10", "0.10,0.10"),
  );
  assert.equal(totals(rows).net, 16020);
  assert.equal(totals(rows).returns, 1);
});
test("全额退款与零基数不产生 NaN", () => {
  const r = analyze(
    readSales(
      sample.split("\r\n").slice(0, 2).join("\r\n").replace("199,0", "199,199"),
    ),
    0,
  );
  assert.equal(r.now.net, 0);
  assert.equal(r.now.rate, 100);
  assert.equal(r.prior, null);
  assert.equal(change(10, 0), "—");
});
test("无效数据被拒绝，重复明细、日期冲突、日期溢出、金额、数量和字段", () => {
  for (const [a, b] of [
    ["A01,2", "A01,1"],
    ["A02", "A01"],
    ["2026-11-01", "2026-02-30"],
    ["199,0", "199,200"],
    ["199,0", "1.999,0"],
    ["199,0", "-1,0"],
    ["1,199", "0,199"],
    ["订单号", "ID"],
  ])
    assert.throws(() => readSales(sample.replace(a, b)));
  assert.throws(() => readSales(""));
});
test("空白日期补零，前后周对比区间互斥", () => {
  const r = analyze(readSales(sample.replace("2026-11-02", "2026-11-14")), 7);
  assert.equal(r.start, "2026-11-08");
  assert.equal(r.prior?.net, 23900);
  assert.equal(r.trend.length, 7);
  assert.equal(r.now.net, 16000);
  assert.equal(r.trend[0].net, 0);
  assert.equal(r.trend[0].prev, 23900);
});
test("所有日期筛选均与商品、品类和曲线对账", () => {
  for (const days of [7, 14, 30, 0]) {
    const r = analyze(demoSales(), days);
    for (const group of [r.items, r.cats, r.trend])
      assert.equal(
        group.reduce((a, b) => a + b.net, 0),
        r.now.net,
      );
  }
});
test("趋势中的上期金额、订单量、客单价和退款率对齐对应日期", () => {
  const rows = demoSales();
  for (const days of [7, 14, 30]) {
    const r = analyze(rows, days);
    for (const [i, point] of r.trend.entries()) {
      const date = new Date(Date.parse(r.prevStart) + 86400000 * i)
        .toISOString()
        .slice(0, 10);
      assert.deepEqual(
        point.previous,
        totals(rows.filter((x) => x.date === date)),
      );
    }
  }
  assert(analyze(rows, 0).trend.every((x) => x.previous === undefined));
});
test("空白日期不展示虚构的零客单价和退款率，真实零值仍展示", () => {
  const empty = totals([]),
    full = totals(readSales(sample).slice(0, 1));
  assert.equal(plottedValue(empty, "net"), 0);
  assert.equal(plottedValue(empty, "count"), 0);
  assert.equal(plottedValue(empty, "avg"), null);
  assert.equal(plottedValue(empty, "rate"), null);
  assert.equal(plottedValue(full, "rate"), 0);
});
