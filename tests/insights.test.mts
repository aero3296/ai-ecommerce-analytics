import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, demoSales, readSales, sample } from "../lib/sales.ts";
import {
  analyzeTools,
  display,
  mask,
  requestSchema,
  snapshot,
  type Input,
} from "../lib/insights.ts";
const { data, labels } = snapshot(analyze(demoSales(), 14));
const ask = (q: string, history: Input["history"] = []) =>
  analyzeTools(
    requestSchema.parse({ question: mask(q, labels), history, data }),
  );
test("销售变化拆解与订单总额一致，含正向抵消", () => {
  const result = ask("最近两周销售额为什么下降？");
  assert.equal(result.infer(), "drivers");
  assert.ok(result.run("compare").text.includes("7,934"));
  assert.deepEqual(
    result.run("drivers").rows.map((x) => display(x[0], labels)),
    ["舒缓精华乳", "帆布托特包", "轻量机械键盘"],
  );
  assert.equal(
    data.items.reduce((sum, x) => sum + x.now.net - x.before.net, 0),
    -793400,
  );
  const f = result.run("refunds");
  assert.ok(f.text.includes("−¥5,763") && f.text.includes("−¥2,171"));
});
test("追问指向上一轮的首款，支持排序、指定商品及无上下文", () => {
  const focus = ask("下降原因").run("drivers").focus;
  const history: Input["history"] = [
    { q: "下降原因", topic: "drivers", focus },
  ];
  const item = ask("它的退款情况呢？", history);
  assert.equal(item.infer(), "product");
  assert.match(item.run("product").text, /−¥370/);
  assert.equal(item.run("product").rows[1][3], "¥555");
  assert.equal(
    display(ask("第二款呢？", history).run("product").text, labels).includes(
      "帆布托特包",
    ),
    true,
  );
  assert.equal(ask("舒缓精华乳怎么样").selected?.id, focus);
  assert.equal(ask("它的退款情况呢？").infer(), "unknown");
  assert.equal(ask("预测明天的利润").infer(), "unknown");
  assert.equal(ask("最近7天销售额").infer(), "unknown");
});
test("汇总快照不含明细、商品名和订单号", () => {
  const request = JSON.stringify(data);
  for (const word of ["S2026", "轻量机械键盘", "舒缓精华乳", "美妆个护"])
    assert(!request.includes(word));
});
test("停销商品与新增商品均参与贡献，缺少上期时明确说明", () => {
  const rows = readSales(sample.replace("2026-11-02", "2026-11-14"));
  const ctx = snapshot(analyze(rows, 7));
  const result = analyzeTools({
    data: ctx.data,
    question: "为什么下降",
    history: [],
  }).run("drivers");
  assert.equal(result.rows.length, 2);
  assert.match(result.text, /减少 ¥239，增长商品合计增加 ¥160/);
  const no = analyzeTools({
    data: snapshot(analyze(rows, 0)).data,
    question: "为什么下降",
    history: [],
  });
  assert.match(no.run("drivers").text, /没有完整/);
});
test("零销售额与无变化、正增长不编造下滑", () => {
  const r = analyzeTools({
    data: snapshot(analyze(demoSales(), 30)).data,
    question: "为什么下降",
    history: [],
  });
  assert.match(r.run("drivers").text, /没有净销售额下滑/);
  const rows = readSales(
    sample.split("\r\n").slice(0, 2).join("\r\n").replace("199,0", "199,199"),
  );
  assert.match(
    analyzeTools({
      data: snapshot(analyze(rows, 0)).data,
      question: "品类",
      history: [],
    }).run("category").text,
    /暂无占比/,
  );
});
