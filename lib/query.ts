import { z } from "zod";
import { money, type Row } from "./sales.ts";

export const metrics = {
  net: "净销售额",
  paid: "实付金额",
  refund: "退款金额",
  orders: "支付订单量",
  returned: "退款订单量",
  qty: "支付件数",
  average: "净客单价",
  rate: "退款订单率",
};
export const groups = {
  product: "商品",
  category: "品类",
  day: "支付日期",
  weekday: "星期",
  total: "全店汇总",
};
export type Metric = keyof typeof metrics;
type Group = keyof typeof groups;
export const planSchema = z.strictObject({
  group: z.enum(["product", "category", "day", "weekday", "total"]),
  metric: z.enum([
    "net",
    "paid",
    "refund",
    "orders",
    "returned",
    "qty",
    "average",
    "rate",
  ]),
  sort: z.enum(["asc", "desc", "time"]),
  limit: z.number().int().min(1).max(50),
  minOrders: z.number().int().min(0).max(10000),
  operator: z.enum(["none", "gt", "gte", "lt", "lte"]),
  threshold: z.number().min(0).max(1e12).multipleOf(0.01),
  start: z.string(),
  end: z.string(),
});
export type Plan = z.infer<typeof planSchema>;
export type Scope = { field: "product" | "category"; id: number; name: string };
export type Entry = Record<Metric, number> & { bucket: number };
export const ops = { none: "", gt: ">", gte: ">=", lt: "<", lte: "<=" };
const financial = new Set(["paid", "refund", "net", "average"]);
export const format = (m: Metric, n: number) =>
  financial.has(m)
    ? money(n)
    : m === "rate"
      ? (n / 100).toFixed(2) + "%"
      : n.toLocaleString("zh-CN");
const factor = (m: Metric) => (financial.has(m) || m === "rate" ? 100 : 1);
const cut = (p: Plan) => Math.round(p.threshold * factor(p.metric));
const dayNumber = (iso: string) => Number(iso.replaceAll("-", ""));
export function checkPlan(input: unknown, from: string, to: string) {
  const p = planSchema.parse(input);
  if (
    !z.iso.date().safeParse(p.start).success ||
    !z.iso.date().safeParse(p.end).success ||
    p.start < from ||
    p.end > to ||
    p.start > p.end
  )
    throw Error("请将查询日期限制在看板所选区间内。");
  if (p.sort === "time" && p.group !== "day" && p.group !== "weekday")
    throw Error("只有日期和星期可按时间排序。");
  if (factor(p.metric) === 1 && !Number.isInteger(p.threshold))
    throw Error("数量阈值必须为整数。");
  if (p.operator === "none" && p.threshold !== 0)
    throw Error("筛选条件缺少比较符。");
  return p;
}
export function examples(start: string, end: string) {
  const p: Plan = {
    group: "category",
    metric: "net",
    sort: "desc",
    limit: 10,
    minOrders: 0,
    operator: "none",
    threshold: 0,
    start,
    end,
  };
  return [
    { q: "各品类净销售额排名前 10", plan: p },
    {
      q: "订单至少 10 笔的商品中，退款率最高的前 5 款",
      plan: { ...p, group: "product", metric: "rate", minOrders: 10, limit: 5 },
    },
    {
      q: "按星期查看平均客单价",
      plan: {
        ...p,
        group: "weekday",
        metric: "average",
        sort: "time",
        limit: 7,
      },
    },
    {
      q: "哪 5 天的支付件数最多？",
      plan: { ...p, group: "day", metric: "qty", limit: 5 },
    },
  ] as const;
}
// The browser retains the reverse map. DuckDB sees only numeric group identifiers.
export function dataset(rows: Row[]) {
  const category = new Map<string, number>(),
    product = new Map<string, number>(),
    orders = new Map<string, number>();
  const labels: { product: string[]; category: string[] } = {
    product: [""],
    category: [""],
  };
  function code(m: Map<string, number>, key: string) {
    if (!m.has(key)) m.set(key, m.size + 1);
    return m.get(key)!;
  }
  const columns = {
    order_id: [] as number[],
    product_id: [] as number[],
    category_id: [] as number[],
    pay_day: [] as number[],
    week_day: [] as number[],
    paid_cents: [] as number[],
    refund_cents: [] as number[],
    units: [] as number[],
  };
  for (const x of rows) {
    const c = code(category, x.category),
      g = code(product, JSON.stringify([x.category, x.name]));
    labels.category[c] = x.category;
    labels.product[g] = x.name;
    columns.order_id.push(code(orders, x.id));
    columns.product_id.push(g);
    columns.category_id.push(c);
    columns.pay_day.push(dayNumber(x.date));
    columns.week_day.push(((new Date(x.date).getUTCDay() + 6) % 7) + 1);
    columns.paid_cents.push(x.paid);
    columns.refund_cents.push(x.refund);
    columns.units.push(x.qty);
  }
  function label(group: Group, n: number) {
    if (group === "day")
      return String(n).replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
    if (group === "weekday") return "星期" + "一二三四五六日"[n - 1];
    if (group === "total") return "合计";
    return labels[group][n];
  }
  function locate(text: string) {
    const found: Scope[] = [];
    for (const field of ["product", "category"] as const) {
      labels[field].forEach((v, id) => {
        if (id && v.length >= 2 && text.includes(v))
          found.push({ field, id, name: v });
      });
    }
    const hits = found.filter(
      (x) => !found.some((y) => y.name !== x.name && y.name.includes(x.name)),
    );
    if (hits.length > 1)
      throw Error(
        "检测到多个或同名商品和品类，请使用唯一全名，每次限定一个范围。",
      );
    const scope = hits[0] as Scope | undefined;
    return {
      scope,
      masked: scope
        ? text.replaceAll(
            scope.name,
            scope.field === "category" ? "[指定品类]" : "[指定商品]",
          )
        : text,
    };
  }
  return { columns, label, locate };
}
export type Data = ReturnType<typeof dataset>;
const key = {
  category: "category_id",
  product: "product_id",
  day: "pay_day",
  weekday: "week_day",
  total: "0::INTEGER",
};
// The grammar is closed: no raw expressions, identifiers or literals from the model.
export function compile(input: Plan, scope?: Scope) {
  const p = checkPlan(input, "2000-01-01", "2099-12-31");
  const filter = [
    "pay_day BETWEEN " + dayNumber(p.start) + " AND " + dayNumber(p.end),
  ];
  if (scope) {
    if (
      !Number.isSafeInteger(scope.id) ||
      scope.id < 1 ||
      !["category", "product"].includes(scope.field)
    )
      throw Error("无效范围");
    filter.push(key[scope.field] + " = " + scope.id);
  }
  // Round only for presentation. A third is greater than 33.33%.
  const score =
    p.metric === "rate"
      ? "(returned * 10000.0 / orders)"
      : p.metric === "average"
        ? "(net::DOUBLE / orders)"
        : p.metric;
  const having = ["orders >= " + p.minOrders];
  if (p.operator !== "none")
    having.push(score + " " + ops[p.operator] + " " + cut(p));
  const order =
    p.sort === "time"
      ? "bucket ASC"
      : score + " " + p.sort.toUpperCase() + ", bucket ASC";
  return [
    "WITH totals AS (",
    "  SELECT " + key[p.group] + " AS bucket,",
    "    SUM(paid_cents)::BIGINT AS paid, SUM(refund_cents)::BIGINT AS refund,",
    "    SUM(units)::BIGINT AS qty, COUNT(DISTINCT order_id) AS orders,",
    "    COUNT(DISTINCT order_id) FILTER (WHERE refund_cents > 0) AS returned",
    "  FROM sales WHERE " + filter.join(" AND "),
    "  GROUP BY 1",
    "), stats AS (",
    "  SELECT *, paid - refund AS net,",
    "    (2 * (paid - refund) + orders) // (2 * orders) AS average,",
    "    (20000 * returned + orders) // (2 * orders) AS rate",
    "  FROM totals",
    ")",
    "SELECT * FROM stats WHERE " + having.join(" AND "),
    "ORDER BY " + order + " LIMIT " + p.limit,
  ].join("\n");
}
export function* matching(data: Data, p: Plan, scope?: Scope) {
  const c = data.columns;
  const first = dayNumber(p.start),
    last = dayNumber(p.end);
  for (let i = 0; i < c.order_id.length; i++) {
    if (c.pay_day[i] < first || c.pay_day[i] > last) continue;
    if (
      scope &&
      (scope.field === "product" ? c.product_id[i] : c.category_id[i]) !==
        scope.id
    )
      continue;
    const bucket = {
      product: c.product_id[i],
      category: c.category_id[i],
      day: c.pay_day[i],
      weekday: c.week_day[i],
      total: 0,
    }[p.group];
    yield { i, bucket };
  }
}
// An independent JS fold checks the complete ranked result against the same source columns.
export function reference(data: Data, p: Plan, scope?: Scope): Entry[] {
  const c = data.columns;
  const acc = new Map<
    number,
    {
      paid: number;
      refund: number;
      qty: number;
      orders: Set<number>;
      returns: Set<number>;
    }
  >();
  for (const { i, bucket } of matching(data, p, scope)) {
    const a = acc.get(bucket) ?? {
      paid: 0,
      refund: 0,
      qty: 0,
      orders: new Set<number>(),
      returns: new Set<number>(),
    };
    a.orders.add(c.order_id[i]);
    if (c.refund_cents[i]) a.returns.add(c.order_id[i]);
    a.paid += c.paid_cents[i];
    a.refund += c.refund_cents[i];
    a.qty += c.units[i];
    acc.set(bucket, a);
  }
  const score = (e: Entry) =>
    p.metric === "rate"
      ? (e.returned * 10000) / e.orders
      : p.metric === "average"
        ? e.net / e.orders
        : e[p.metric];
  const result: Entry[] = [];
  for (const [bucket, a] of acc) {
    const orders = a.orders.size,
      returned = a.returns.size,
      net = a.paid - a.refund;
    const e = {
      bucket,
      net,
      orders,
      returned,
      paid: a.paid,
      refund: a.refund,
      qty: a.qty,
      rate: Math.round((returned * 10000) / orders),
      average: Math.round(net / orders),
    };
    const v = score(e),
      t = cut(p);
    if (
      orders >= p.minOrders &&
      { none: true, gt: v > t, gte: v >= t, lt: v < t, lte: v <= t }[p.operator]
    )
      result.push(e);
  }
  return result
    .sort(
      (a, b) =>
        (p.sort === "time"
          ? 0
          : (p.sort === "asc" ? 1 : -1) * (score(a) - score(b))) ||
        a.bucket - b.bucket,
    )
    .slice(0, p.limit);
}
export function verify(actual: Entry[], expected: Entry[]) {
  const keys = ["bucket", ...Object.keys(metrics)] as (keyof Entry)[];
  if (
    actual.length !== expected.length ||
    actual.some((row, i) => keys.some((k) => row[k] !== expected[i][k]))
  )
    throw Error("SQL 结果与独立汇总不一致，未展示数据。");
}
