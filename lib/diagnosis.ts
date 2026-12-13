import { money, percent, type Report } from "./sales.ts";

export type Alert = {
  kind: "sales" | "rate" | "day";
  title: string;
  detail: string;
  action: string;
  day?: string;
};
export function diagnose(r: Report) {
  const { now: n, prior: p } = r;
  const alerts: Alert[] = [];
  const comparisons = new Map<
    string,
    { name: string; category: string; now: number; before: number }
  >();
  if (p)
    for (const key of ["now", "before"] as const) {
      for (const item of key === "now" ? r.items : r.priorItems) {
        const { name, category } = item,
          id = JSON.stringify([category, name]);
        const entry = comparisons.get(id) ?? {
          name,
          category,
          now: 0,
          before: 0,
        };
        entry[key] = item.net;
        comparisons.set(id, entry);
      }
    }
  const rank = <T extends { now: number; before: number }>(
    items: Iterable<T>,
  ) =>
    Array.from(items, (row) => ({ ...row, delta: row.now - row.before })).sort(
      (a, b) => a.delta - b.delta,
    );
  const products = rank(comparisons.values());
  const cats = new Map<string, { name: string; now: number; before: number }>();
  for (const row of products) {
    const c = cats.get(row.category) ?? {
      name: row.category,
      now: 0,
      before: 0,
    };
    c.now += row.now;
    c.before += row.before;
    cats.set(c.name, c);
  }
  const categories = rank(cats.values());
  const diff = p ? n.net - p.net : 0;
  // Change volume first at the old price, then change basket at the new volume.
  const volume = p?.count
    ? Math.round((n.count - p.count) * (p.net / p.count))
    : null;
  const bridge = p
    ? {
        paid: diff + n.refund - p.refund,
        refundImpact: p.refund - n.refund,
        volume,
        basket: volume === null ? null : diff - volume,
      }
    : null;
  if (p && Math.min(n.count, p.count) >= 30) {
    if (p.net > 0 && -diff * 20 >= p.net)
      alerts.push({
        kind: "sales",
        title: "净销售额下降 " + percent((-diff * 100) / p.net),
        detail:
          "比上期减少 " + money(-diff) + "，本期共 " + n.count + " 笔订单。",
        action: "对照实付与退款变化，复核下滑金额最大的商品。",
      });
    if ((n.returns * p.count - p.returns * n.count) * 100 >= n.count * p.count)
      alerts.push({
        kind: "rate",
        title: "退款订单率上升 " + (n.rate - p.rate).toFixed(2) + " 个百分点",
        detail:
          "本期 " +
          n.returns +
          " 笔退款订单，退款订单率从 " +
          percent(p.rate) +
          " 升至 " +
          percent(n.rate) +
          "。",
        action: "逐笔核对退款记录，再查售后原因。",
      });
  }
  const unusual: { strength: number; alert: Alert }[] = [];
  if (r.step === 1)
    for (let i = 7; i < r.trend.length; i++) {
      const t = r.trend[i],
        history = r.trend.slice(i - 7, i);
      if (t.count < 10 || history.some((x) => x.count < 10)) continue;
      const mean = history.reduce((s, x) => s + x.net, 0) / 7;
      if (!mean) continue;
      const sd = Math.sqrt(
        history.reduce((s, x) => s + (x.net - mean) ** 2, 0) / 6,
      );
      const gap = t.net - mean;
      if (Math.abs(gap) < Math.max(mean * 0.3, 2.5 * sd)) continue;
      unusual.push({
        strength: Math.abs(gap) / mean,
        alert: {
          kind: "day",
          day: t.day,
          title: t.day + " 销售额" + (gap > 0 ? "偏高" : "偏低"),
          detail:
            "当日净额 " +
            money(t.net) +
            "，此前七天日均 " +
            money(Math.round(mean)) +
            "，偏离 " +
            percent((Math.abs(gap) * 100) / mean) +
            "。",
          action: "核对当天大额订单与退款，再查活动记录。",
        },
      });
    }
  alerts.push(
    ...unusual
      .sort((a, b) => b.strength - a.strength)
      .slice(0, 3)
      .map((x) => x.alert),
  );
  return { alerts, products, categories, bridge };
}
export type Diagnosis = ReturnType<typeof diagnose>;
