import test from "node:test";
import assert from "node:assert/strict";
import { readSales, sample, analyze, demoSales } from "../lib/sales.ts";
import {
  checkPlan,
  compile,
  dataset,
  examples,
  reference,
  verify,
  format,
  type Plan,
} from "../lib/query.ts";

const rows = readSales(sample),
  data = dataset(rows);
const p: Plan = {
  ...examples("2026-11-01", "2026-11-02")[0].plan,
  group: "total",
};
test("查询当前范围的整店汇总，多行同一订单去重，部分退款计一次", () => {
  const [actual] = reference(data, p);
  assert.deepEqual(actual, {
    bucket: 0,
    orders: 2,
    qty: 4,
    net: 39900,
    paid: 40900,
    refund: 1000,
    returned: 1,
    rate: 5000,
    average: 19950,
  });
  assert.equal(format("rate", actual.rate), "50.00%");
  assert.equal(format("average", actual.average), "¥199.5");
  assert.equal(reference(data, { ...p, end: p.start })[0].orders, 1);
  assert.match(compile(p), /COUNT\(DISTINCT order_id\)/);
});
test("完整品类名在本地替换为标记和整数，SQL 不包含用户文本", () => {
  const { masked, scope } = data.locate("数码的净销售额");
  assert.equal(masked, "[指定品类]的净销售额");
  assert.equal(reference(data, p, scope)[0].net, 35900);
  assert(!compile(p, scope).includes("数码"));
  assert.throws(() => data.locate("数码和配件"));
});
test("计划拒绝未知字段、超出时间范围、无效排序和无限条数", () => {
  for (const patch of [
    { rawSql: "irrelevant" },
    { start: "2026-10-01" },
    { end: "2026-11-59" },
    { sort: "time" },
    { limit: 51 },
    { group: "user" },
    { minOrders: -1 },
    { operator: "bad" },
    { metric: "cost" },
  ]) {
    assert.throws(() => checkPlan({ ...p, ...patch }, p.start, p.end));
  }
});
test("退款订单率按基点筛选，最低订单数在分组之后生效", () => {
  const x: Plan = {
    ...p,
    group: "product",
    metric: "rate",
    operator: "gte",
    threshold: 10,
  };
  assert.match(compile(x), /returned .*10000.*orders.*>= 1000/);
  assert.equal(reference(data, x).length, 1);
  assert.equal(reference(data, { ...x, minOrders: 2 }).length, 0);
});
test("核对环节拒绝错误金额、错误顺序与遗漏行", () => {
  const r = analyze(demoSales(), 14);
  const out = reference(dataset(r.selected), examples(r.start, r.end)[0].plan);
  assert.doesNotThrow(() => verify(out, out));
  assert.throws(() => verify(out.slice(1), out));
  assert.throws(() => verify([...out].reverse(), out));
  assert.throws(() =>
    verify(
      out.map((x) => ({ ...x, net: x.net + 1 })),
      out,
    ),
  );
});
test("三笔订单退款一笔，实际退款率高于显示值 33.33%", () => {
  const three = dataset(readSales(sample.replace("A01,2,", "A03,2,")));
  const plan: Plan = { ...p, metric: "rate", operator: "gt", threshold: 33.33 };
  const [row] = reference(three, plan);
  assert.equal(format("rate", row.rate), "33.33%");
  assert.equal(reference(three, { ...plan, operator: "lte" }).length, 0);
});
test("客单价显示到分后相同，排名和门槛按未舍入值计算", () => {
  const split = dataset(
    [100, 100, 100, 101].map((paid, i) => ({
      ...rows[0],
      id: String(i),
      name: i ? "甲" : "乙",
      paid,
      refund: 0,
    })),
  );
  const plan: Plan = { ...p, group: "product", metric: "average" };
  const ranked = reference(split, plan);
  assert.deepEqual(
    ranked.map((r) => [split.label("product", r.bucket), r.average]),
    [
      ["甲", 100],
      ["乙", 100],
    ],
  );
  assert.deepEqual(
    reference(split, { ...plan, operator: "gt", threshold: 1 }),
    ranked.slice(0, 1),
  );
});
