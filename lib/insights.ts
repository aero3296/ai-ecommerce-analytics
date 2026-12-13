import { z } from "zod";
import { type Report, change, money, percent } from "./sales.ts";

export const names = {
  overview: "经营指标",
  compare: "两期对比",
  drivers: "商品增减贡献",
  refunds: "退款影响",
  product: "单品表现",
  ranking: "商品排行",
  category: "品类构成",
  peak: "销售高峰",
  report: "经营报告",
  unknown: "范围检查",
};
export type Tool = keyof typeof names;
const natural = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const stats = z.object({
  net: natural,
  refund: natural,
  count: natural,
  qty: natural,
  returns: natural,
});
const ref = z.string().regex(/^P[1-9][0-9]{0,4}$/);
export const requestSchema = z.object({
  question: z.string().trim().min(1).max(280),
  history: z
    .array(
      z.object({
        q: z.string().max(280),
        topic: z.enum(Object.keys(names) as [Tool, ...Tool[]]),
        focus: ref.optional(),
      }),
    )
    .max(6),
  data: z.object({
    start: z.iso.date(),
    end: z.iso.date(),
    now: stats,
    prior: stats.nullable(),
    items: z
      .array(z.object({ id: ref, now: stats, before: stats }))
      .min(1)
      .max(10000),
    cats: z.array(natural).max(5),
    peak: z.object({ day: z.iso.date(), net: natural }).nullable(),
  }),
});
export type Input = z.infer<typeof requestSchema>;
type Stats = z.infer<typeof stats>;
type Product = Input["data"]["items"][number];
const empty = { net: 0, refund: 0, count: 0, qty: 0, returns: 0 };
function pick(x: Stats = empty) {
  return {
    net: x.net,
    refund: x.refund,
    count: x.count,
    qty: x.qty,
    returns: x.returns,
  };
}
// All identifiers used outside the browser are local to this report.
export function snapshot(r: Report) {
  const id = (x: { name: string; category: string }) =>
    JSON.stringify([x.name, x.category]);
  const a = new Map(r.items.map((x) => [id(x), x])),
    b = new Map(r.priorItems.map((x) => [id(x), x]));
  const products = [...new Map([...b, ...a]).values()];
  const labels: Record<string, string> = {};
  const duplicate = new Set<string>(),
    seen = new Set<string>();
  for (const p of products) {
    if (seen.has(p.name)) duplicate.add(p.name);
    seen.add(p.name);
  }
  const items = products.map((p, i) => {
    const key = "P" + (i + 1);
    labels[key] = duplicate.has(p.name) ? p.category + " · " + p.name : p.name;
    return { id: key, now: pick(a.get(id(p))), before: pick(b.get(id(p))) };
  });
  const cats = r.cats.slice(0, 5).map((c, i) => {
    labels["C" + (i + 1)] = c.name;
    return c.net;
  });
  const peak = r.trend.reduce((a, b) => (a.net >= b.net ? a : b));
  return {
    labels,
    data: {
      start: r.start,
      end: r.end,
      now: pick(r.now),
      prior: r.prior ? pick(r.prior) : null,
      items,
      cats,
      peak: r.step === 1 ? { day: peak.day, net: peak.net } : null,
    },
  };
}
export function display(s: string, labels: Record<string, string>) {
  return s.replace(/\[(P\d+|C\d+)\]/g, (_, id) => labels[id] || id);
}
export function mask(q: string, labels: Record<string, string>) {
  const lookup = new Map(
    Object.entries(labels)
      .filter(([, v]) => v.length >= 2)
      .map(([k, v]) => [v, k]),
  );
  const sizes = [...new Set(Array.from(lookup.keys(), (x) => x.length))].sort(
    (a, b) => b - a,
  );
  let out = "";
  for (let i = 0; i < q.length;) {
    const size = sizes.find((n) => lookup.has(q.slice(i, i + n)));
    if (size) {
      out += "[" + lookup.get(q.slice(i, i + size)) + "]";
      i += size;
    } else out += q[i++];
  }
  return out;
}
export function digest(r: Report) {
  const { now: n, prior: p } = r;
  const trend =
    p && p.net
      ? "净销售额较上期" +
        (n.net >= p.net ? "增长 " : "下降 ") +
        change(n.net, p.net).replace(/^[+-]/, "") +
        "。"
      : "";
  const top = n.net
    ? "「" +
      r.items[0].name +
      "」净销售额最高，达到 " +
      money(r.items[0].net) +
      "。"
    : "暂无正净销售额。";
  return trend + top;
}
const signed = (n: number) =>
  n < 0 ? "−" + money(-n) : n > 0 ? "+" + money(n) : money(0);
const avg = (s: Stats) => (s.count ? money(Math.round(s.net / s.count)) : "—");
const rate = (s: Stats) =>
  s.count ? percent((s.returns * 100) / s.count) : "—";
const delta = (x: Product) => x.now.net - x.before.net;
const gross = (s: Stats) => s.net + s.refund;
export type Fact = {
  tool: Tool;
  text: string;
  columns: string[];
  rows: string[][];
  focus?: string;
};
export function analyzeTools({ question: q, history, data: d }: Input) {
  const n = d.now,
    p = d.prior,
    last = history.at(-1);
  const sorted = [...d.items].sort((a, b) => delta(a) - delta(b));
  const products = new Map(d.items.map((x) => [x.id, x]));
  const explicit = q.match(/\[(P\d+)\]/)?.[1];
  const ordinal = q.match(/第([一二三123])/)?.[1];
  const declines = sorted.filter((x) => delta(x) < 0);
  const leaders = [...d.items].sort((a, b) => b.now.net - a.now.net);
  const refs =
    history
      .slice()
      .reverse()
      .find(
        (x) =>
          x.topic === "ranking" ||
          x.topic === "drivers" ||
          x.topic === "report",
      )?.topic === "ranking"
      ? leaders
      : declines.length
        ? declines
        : sorted.slice().reverse();
  const index = ordinal ? "一二三123".indexOf(ordinal) % 3 : -1;
  const context = last?.focus;
  const focus =
    explicit ||
    (ordinal
      ? refs[index]?.id
      : /它|这款|该商品|这个商品|该款|这件|它的|这一个/.test(q)
        ? context
        : undefined);
  const selected = focus ? products.get(focus) : undefined;
  const missing =
    "没有完整的等长上期，无法判断变化。请切换较短的日期范围或补充上一期数据。";
  function infer(): Tool {
    if (
      /成本|利润|访客|广告|转化率|库存|预测|天气|明天|昨天|流量|去年|上月|今天|前天|下周|\d+月|\d{4}-|上周|本月/.test(
        q,
      )
    )
      return "unknown";
    const period = q.match(/(?:近|过去|最近)?\s*(\d+|两|一)\s*(天|周)/);
    if (
      period &&
      (period[1] === "两" ? 2 : period[1] === "一" ? 1 : +period[1]) *
        (period[2] === "周" ? 7 : 1) !==
        (Date.parse(d.end) - Date.parse(d.start)) / 86400000 + 1
    )
      return "unknown";
    if (focus || ordinal || /它|这款|该商品/.test(q))
      return selected ? "product" : "unknown";
    if (/报告|总结|诊断|建议|经营分析/.test(q)) return "report";
    if (
      /拆解|归因|原因|为什么|拖累|贡献下降|影响最大|拉动|下滑|下降|掉了|跌|哪些商品/.test(
        q,
      )
    )
      return "drivers";
    if (/分类|类目|品类/.test(q)) return "category";
    if (/退款|退货|售后/.test(q)) return "refunds";
    if (/哪天|高峰|哪一天|峰值/.test(q)) return "peak";
    if (/商品|产品|排行|哪款|卖得|热销|销量/.test(q)) return "ranking";
    if (/比较|变化|环比|上期|对比|增加|增长/.test(q)) return "compare";
    if (/销售|营收|订单|多少单|客单|几单|收入|实付/.test(q)) return "overview";
    return "unknown";
  }
  function run(tool: Tool): Fact {
    const fact = (
      text: string,
      columns: string[] = [],
      rows: string[][] = [],
      focus?: string,
    ): Fact => ({ tool, text, columns, rows, focus });
    switch (tool) {
      case "overview":
        return fact(
          "本期净销售额 " +
            money(n.net) +
            "，共 " +
            n.count +
            " 笔支付订单，净客单价 " +
            avg(n) +
            "。",
          ["实付", "退款", "净销售额", "支付件数"],
          [[money(gross(n)), money(n.refund), money(n.net), String(n.qty)]],
        );
      case "compare":
        return !p
          ? fact(missing)
          : fact(
              "净销售额较上期" +
                (n.net === p.net
                  ? "持平"
                  : (n.net > p.net ? "增加 " : "减少 ") +
                    money(Math.abs(n.net - p.net)) +
                    (p.net ? "（" + change(n.net, p.net) + "）" : "")) +
                "。",
              ["指标", "上期", "本期"],
              [
                ["净销售额", money(p.net), money(n.net)],
                ["支付订单", String(p.count), String(n.count)],
                ["净客单价", avg(p), avg(n)],
                ["退款率", rate(p), rate(n)],
              ],
            );
      case "drivers": {
        if (!p) return fact(missing);
        const falls = declines.slice(0, 3),
          up = sorted.filter((x) => delta(x) > 0).reverse();
        const loss = -declines.reduce((a, x) => a + delta(x), 0),
          gain = up.reduce((a, x) => a + delta(x), 0);
        const show = falls.length ? falls : up.slice(0, 3);
        return fact(
          "下滑商品合计减少 " +
            money(loss) +
            "，增长商品合计增加 " +
            money(gain) +
            "。" +
            (falls.length
              ? "其中 [" +
                falls[0].id +
                "] 减少 " +
                money(-delta(falls[0])) +
                "，是减少金额最多的商品。"
              : "没有净销售额下滑的商品。"),
          ["商品", "上期净额", "本期净额", "净增减"],
          show.map((x) => [
            "[" + x.id + "]",
            money(x.before.net),
            money(x.now.net),
            signed(delta(x)),
          ]),
          show[0]?.id,
        );
      }
      case "refunds": {
        const gap = p ? n.refund - p.refund : 0;
        return fact(
          "本期 " +
            n.returns +
            " 笔订单发生退款，共 " +
            money(n.refund) +
            "，退款订单率 " +
            rate(n) +
            "。" +
            (p
              ? "实付变化 " +
                signed(gross(n) - gross(p)) +
                "，退款变化对净额的影响为 " +
                signed(-gap) +
                "。"
              : ""),
          ["口径", "实付", "退款", "净额"],
          [
            ...(p
              ? [["上期", money(gross(p)), money(p.refund), money(p.net)]]
              : []),
            ["本期", money(gross(n)), money(n.refund), money(n.net)],
          ],
        );
      }
      case "product": {
        if (!selected)
          return fact("请指定商品全名，或在商品分析后追问第一款。");
        const x = selected.now,
          y = selected.before;
        return fact(
          "[" +
            selected.id +
            "] 本期净额 " +
            money(x.net) +
            "，退款率 " +
            rate(x) +
            "。" +
            (p
              ? "实付变化 " +
                signed(gross(x) - gross(y)) +
                "，退款影响 " +
                signed(y.refund - x.refund) +
                "，合计 " +
                signed(x.net - y.net) +
                "。"
              : ""),
          ["时段", "件数", "实付", "退款", "退款订单"],
          [
            ...(p
              ? [
                  [
                    "上期",
                    String(y.qty),
                    money(gross(y)),
                    money(y.refund),
                    String(y.returns),
                  ],
                ]
              : []),
            [
              "本期",
              String(x.qty),
              money(gross(x)),
              money(x.refund),
              String(x.returns),
            ],
          ],
          selected.id,
        );
      }
      case "ranking": {
        const top = leaders.filter((x) => x.now.count).slice(0, 5);
        const best = leaders.reduce((a, b) => (a.now.qty >= b.now.qty ? a : b));
        return fact(
          (n.net
            ? "[" +
              top[0].id +
              "] 净销售额最高，达到 " +
              money(top[0].now.net) +
              "。"
            : "本期净销售额为零。") +
            "支付件数最多的是 [" +
            best.id +
            "]，共 " +
            best.now.qty +
            " 件。",
          ["商品", "净销售额", "支付件数", "退款率"],
          top.map((x) => [
            "[" + x.id + "]",
            money(x.now.net),
            String(x.now.qty),
            rate(x.now),
          ]),
          top[0].id,
        );
      }
      case "category":
        return fact(
          n.net
            ? "[C1] 的净销售额占比最高，为 " +
                percent((d.cats[0] * 100) / n.net) +
                "。"
            : "本期净销售额为零，暂无占比。",
          ["品类", "净销售额", "占比"],
          d.cats.map((v, i) => [
            "[C" + (i + 1) + "]",
            money(v),
            n.net ? percent((v * 100) / n.net) : "—",
          ]),
        );
      case "peak":
        return fact(
          !d.peak
            ? "请将日期范围缩短至 90 天以内。"
            : !n.net
              ? "本期净销售额为零。"
              : d.peak.day + " 的净销售额最高，为 " + money(d.peak.net) + "。",
        );
      case "report":
        return fact("先核对净销售额和实付变化，再查看商品表现与退款。");
      default:
        return fact(
          "当前只分析所选时段和紧邻上期的订单数据。请检查日期范围或使用商品全名。缺少的指标无法推断。",
        );
    }
  }
  return { infer, run, selected };
}
