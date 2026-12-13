"use client";
import data from "@/lib/olist.json";
import { useState } from "react";
import { ArrowUpRight, Truck, Clock3, Star, Wallet } from "lucide-react";
import { LateTrend } from "./late-trend";

type Bucket = (typeof data)[number];
const states = [...new Set(data.map((r) => r.state))].sort();
const first = Date.parse(data[0].month + "-01");
const months: string[] = [];
for (
  let d = new Date(first);
  d.toISOString().slice(0, 7) <= data.at(-1)!.month;
  d.setUTCMonth(d.getUTCMonth() + 1)
)
  months.push(d.toISOString().slice(0, 7));
const count = (n: number) => n.toLocaleString("zh-CN");
const rate = (n: number, total: number) =>
  total ? ((100 * n) / total).toFixed(2) + "%" : "—";
const avg = (n: number, total: number) =>
  total ? (n / total).toFixed(2) : "—";
function sum(rows: Bucket[]) {
  const t = {
    orders: 0,
    late: 0,
    paid: 0,
    days: 0,
    lateRated: 0,
    lateStars: 0,
    onTimeRated: 0,
    onTimeStars: 0,
  };
  for (const r of rows)
    for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += r[k];
  return t;
}
export function Fulfillment() {
  const [range, setRange] = useState(0),
    [state, setState] = useState(""),
    [min, setMin] = useState(500);
  const periods = months.slice(-range);
  const selected = data.filter((r) => periods.includes(r.month));
  const rows = selected.filter((r) => !state || r.state === state);
  const all = sum(rows);
  const points = periods.map((month) => ({
    month,
    ...sum(rows.filter((r) => r.month === month)),
  }));
  const ranks = states
    .map((id) => ({ id, ...sum(selected.filter((r) => r.state === id)) }))
    .filter((t) => t.orders >= min)
    .sort((a, b) => b.late / b.orders - a.late / a.orders);
  const kpis = [
    {
      title: "已送达订单",
      value: count(all.orders),
      note: "按订单号去重",
      icon: Truck,
    },
    {
      title: "晚到率",
      value: rate(all.late, all.orders),
      note: count(all.late) + " 笔晚到",
      icon: Clock3,
    },
    {
      title: "平均送达时长",
      value: avg(all.days, all.orders) + " 天",
      note: "购买日至签收日",
      icon: Truck,
    },
    {
      title: "实付合计 · BRL",
      value:
        "R$ " +
        (all.paid / 100).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      note: "含运费，合并多次支付",
      icon: Wallet,
    },
  ];
  return (
    <section className="ol-page">
      <div className="ol-filters">
        <div className="switch">
          {[0, 12, 6, 3].map((n) => (
            <button
              className={n === range ? "chosen" : ""}
              key={n}
              aria-pressed={n === range}
              onClick={() => setRange(n)}
            >
              {n ? "末 " + n + " 个月" : "全部月份"}
            </button>
          ))}
        </div>
        <label>
          收货州
          <select value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">全部州</option>
            {states.map((id) => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
        <small>
          {periods[0]} 至 {periods.at(-1)}
        </small>
      </div>
      <div className="ol-metrics">
        {kpis.map(({ title, value, note, icon: Icon }) => (
          <article className="panel" key={title}>
            <small>
              <Icon size={15} />
              {title}
            </small>
            <strong>{value}</strong>
            <small>{note}</small>
          </article>
        ))}
      </div>
      <div className="pair">
        <section className="panel">
          <h2>每月晚到率</h2>
          <small className="ol-caption">按下单月统计 · 无样本月份留空</small>
          <LateTrend points={points} />
        </section>
        <section className="panel ol-stars">
          <h2>
            <Star size={17} /> 不同送达情况的平均评分
          </h2>
          {(
            [
              ["准时或提前", all.onTimeStars, all.onTimeRated],
              ["晚到", all.lateStars, all.lateRated],
            ] as const
          ).map(([key, s, n]) => (
            <div key={key}>
              <div className="panelhead">
                <b>{key}</b>
                <strong>{avg(s, n)} / 5</strong>
              </div>
              <div className="ol-meter">
                <span style={{ width: (n ? (20 * s) / n : 0) + "%" }} />
              </div>
              <small>{count(n)} 份有效评价</small>
            </div>
          ))}
          <p>
            每单仅取最后一次有效评价。不同组的评分差异不能单独证明配送晚到是低分原因。
          </p>
        </section>
      </div>
      <section className="panel">
        <div className="panelhead">
          <h2>各州晚到率对比</h2>
          <label>
            最少订单
            <select value={min} onChange={(e) => setMin(+e.target.value)}>
              {[1, 100, 500, 1000].map((v) => (
                <option key={v} value={v}>
                  {count(v)} 笔
                </option>
              ))}
            </select>
          </label>
        </div>
        <small className="ol-caption">
          按所选月份比较全部州，点击州代码筛选上方图表。
        </small>
        <div className="ol-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "收货州",
                  "已送达",
                  "晚到",
                  "晚到率",
                  "平均天数",
                  "平均星级",
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranks.map((t) => (
                <tr key={t.id} className={state === t.id ? "ol-focus" : ""}>
                  <td>
                    <button
                      className="link"
                      onClick={() => {
                        setState(t.id);
                        window.scrollTo({ top: 0 });
                      }}
                    >
                      {t.id} <ArrowUpRight size={13} />
                    </button>
                  </td>
                  <td>{count(t.orders)}</td>
                  <td>{count(t.late)}</td>
                  <td>
                    <b>{rate(t.late, t.orders)}</b>
                  </td>
                  <td>{avg(t.days, t.orders)}</td>
                  <td>
                    {avg(
                      t.lateStars + t.onTimeStars,
                      t.lateRated + t.onTimeRated,
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!ranks.length && <p>当前月份没有符合门槛的州，请降低订单数。</p>}
        </div>
      </section>
      <div className="ol-note">
        来源{" "}
        <a
          href="https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce"
          rel="noreferrer"
          target="_blank"
        >
          Olist 巴西电商公开数据
        </a>{" "}
        ·{" "}
        <a
          href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY-NC-SA 4.0
        </a>{" "}
        ·
        已按购买月和州汇总。只纳入已送达、支付及日期有效的订单。实际送达日晚于预计送达日计为晚到。样本首尾月份可能不完整，未与店铺订单合并。
      </div>
    </section>
  );
}
