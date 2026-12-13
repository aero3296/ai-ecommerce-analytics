import { parse } from "csv-parse/browser/esm/sync";
export type Row = {
  id: string;
  line: string;
  date: string;
  name: string;
  category: string;
  qty: number;
  paid: number;
  refund: number;
};
const fields = [
  "订单号",
  "明细号",
  "支付日期",
  "商品",
  "品类",
  "数量",
  "实付金额",
  "退款金额",
];
export const sample =
  fields.join(",") +
  "\r\nA01,1,2026-11-01,蓝牙耳机,数码,1,199,0\r\nA01,2,2026-11-01,充电线,配件,2,50,10\r\nA02,1,2026-11-02,键盘,数码,1,160,0";
export function readSales(text: string): Row[] {
  let t: string[][];
  try {
    t = parse(text, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      max_record_size: 4096,
      to: 10002,
    });
  } catch {
    throw Error("解析失败，请检查 CSV 的列数、引号和编码。");
  }
  const header = t.shift() || [],
    indexes = fields.map((h) => header.indexOf(h));
  if (indexes.includes(-1) || header.length !== 8)
    throw Error("表头不匹配，请下载模板并保留 8 个字段。");
  if (!t.length || t.length > 10000) throw Error("请提供 1 到 10,000 条明细。");
  const keys = new Set<string>(),
    dates = new Map<string, string>();
  return t.map((record, i) => {
    const [id, line, date, name, category, q, a, b] = indexes.map((k) =>
      record[k].trim(),
    );
    function fail(reason: string): never {
      throw Error("第 " + (i + 1) + " 条明细：" + reason);
    }
    if ([id, line, name, category].some((x) => !x || x.length > 80))
      fail("订单号、明细号、商品和品类不能为空或超过 80 字。");
    if (
      !/^20\d\d-\d\d-\d\d$/.test(date) ||
      !isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      fail("支付日期须为有效的 YYYY-MM-DD（2000 至 2099 年）。");
    if (dates.has(id) && dates.get(id) !== date)
      fail("同一订单的支付日期不一致。");
    dates.set(id, date);
    const k = JSON.stringify([id, line]);
    if (keys.has(k)) fail("订单号和明细号重复。");
    keys.add(k);
    if (!/^[1-9]\d{0,5}$/.test(q)) fail("数量须为 1 至 999999 的整数。");
    function cents(s: string) {
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(s))
        fail("金额须为非负数，整数最多 8 位，小数最多 2 位。");
      const [x, y = ""] = s.split(".");
      return Number(x) * 100 + Number(y.padEnd(2, "0"));
    }
    const paid = cents(a),
      refund = cents(b);
    if (refund > paid) fail("退款超过实付金额。");
    return { id, line, date, name, category, qty: +q, paid, refund };
  });
}
const shift = (d: string, n: number) =>
  new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10);
export function demoSales() {
  const goods: [string, string, number][] = [
    ["云感降噪耳机", "数码电子", 269],
    ["轻量机械键盘", "数码电子", 359],
    ["随行保温杯", "家居生活", 128],
    ["城市通勤双肩包", "服饰箱包", 229],
    ["户外折叠椅", "运动户外", 158],
    ["柔光阅读灯", "家居生活", 165],
    ["速干运动衫", "运动户外", 119],
    ["舒缓精华乳", "美妆个护", 185],
    ["帆布托特包", "服饰箱包", 139],
    ["氨基酸洁面泡沫", "美妆个护", 79],
  ];
  let seed = 46;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows: Row[] = [];
  for (let d = 0; d < 60; d++) {
    const date = shift("2026-11-30", d - 59),
      count = Math.round(
        (25 + d * 0.32 + 8 * Math.sin(d * 1.04) + rand() * 14) *
          (d === 40 ? 1.6 : 1),
      );
    for (let i = 0; i < count; i++) {
      const [name, category, price] =
        goods[Math.floor(rand() ** 1.14 * goods.length)];
      const qty = rand() < 0.1 ? 2 : 1,
        paid = price * qty * 100;
      rows.push({
        id: "S" + date.replaceAll("-", "") + String(i).padStart(3, "0"),
        line: "1",
        date,
        name,
        category,
        qty,
        paid,
        refund: rand() < (d < 30 ? 0.058 : 0.038) ? paid : 0,
      });
    }
  }
  return rows.reverse();
}
export const money = (n: number) =>
  "¥" + (n / 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
export const percent = (n: number) => n.toFixed(2) + "%";
export function totals(rows: Row[]) {
  const ids = new Set<string>(),
    returns = new Set<string>();
  let net = 0,
    qty = 0,
    refund = 0;
  for (const x of rows) {
    ids.add(x.id);
    if (x.refund) returns.add(x.id);
    net += x.paid - x.refund;
    qty += x.qty;
    refund += x.refund;
  }
  const count = ids.size;
  return {
    net,
    count,
    qty,
    refund,
    returns: returns.size,
    avg: count ? Math.round(net / count) : 0,
    rate: count ? (returns.size * 100) / count : 0,
  };
}
function by(rows: Row[], key: (x: Row) => string) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const k = key(row);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(row);
  }
  return groups;
}
export function analyze(rows: Row[], days: number) {
  const dates = rows.map((x) => x.date).sort(),
    end = dates.at(-1)!,
    first = dates[0];
  const start = days ? shift(end, 1 - days) : first,
    prevStart = shift(start, -days),
    prevEnd = shift(start, -1);
  const selected = rows.filter((x) => x.date >= start);
  const past =
    days && first <= prevStart
      ? rows.filter((x) => x.date >= prevStart && x.date < start)
      : null;
  const products = (rows: Row[]) =>
    Array.from(
      by(rows, (x) => JSON.stringify([x.name, x.category])).values(),
      (g) => ({ name: g[0].name, category: g[0].category, ...totals(g) }),
    ).sort((a, b) => b.net - a.net);
  const items = products(selected);
  const priorItems = past ? products(past) : [];
  const cats = Array.from(
    by(selected, (x) => x.category),
    ([name, g]) => ({ name, net: totals(g).net }),
  ).sort((a, b) => b.net - a.net);
  const current = by(selected, (x) => x.date),
    previous = by(past || [], (x) => x.date);
  const span = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1,
    step = Math.ceil(span / 90);
  const trend = [];
  for (let i = 0; i < span; i += step) {
    const day = shift(start, i),
      group: Row[] = [];
    const priorGroup: Row[] = [];
    for (let j = i; j < Math.min(span, i + step); j++) {
      group.push(...(current.get(shift(start, j)) || []));
      if (past) priorGroup.push(...(previous.get(shift(prevStart, j)) || []));
    }
    const before = past ? totals(priorGroup) : undefined;
    trend.push({ day, ...totals(group), prev: before?.net, previous: before });
  }
  return {
    start,
    end,
    prevStart,
    prevEnd,
    selected,
    items,
    priorItems,
    cats,
    trend,
    step,
    now: totals(selected),
    prior: past ? totals(past) : null,
  };
}
export type Report = ReturnType<typeof analyze>;
export function change(n: number, p: number | undefined, points = false) {
  if (p === undefined || (!points && !p)) return "—";
  const v = points ? n - p : (100 * (n - p)) / p;
  return (
    (v > 0 ? "+" : "") +
    v.toFixed(points ? 2 : 1) +
    (points ? " 个百分点" : "%")
  );
}
export function plottedValue(
  row: ReturnType<typeof totals>,
  metric: "net" | "count" | "avg" | "rate",
) {
  if (!row.count && (metric === "avg" || metric === "rate")) return null;
  return row[metric];
}
