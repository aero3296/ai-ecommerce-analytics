"use client";
import type { Metric } from "./trend";
import {
  Wallet,
  ShoppingBag,
  ReceiptText,
  Undo2,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  Headphones,
  Keyboard,
  ShoppingBasket,
  Backpack,
  CupSoda,
  Package,
} from "lucide-react";
import {
  Card,
  CardHeader,
  CardDescription,
  CardTitle,
  CardAction,
} from "./card";
import { type Report, money, change, percent } from "@/lib/sales";

const colors = [
  "#7055e9",
  "#43b9ab",
  "#ffb368",
  "#77a2ff",
  "#f18fad",
  "#a6b2c8",
];
const defs = [
  {
    key: "net",
    name: "净销售额",
    icon: Wallet,
    format: money,
    color: colors[0],
  },
  {
    key: "count",
    name: "支付订单量",
    icon: ShoppingBag,
    format: (x: number) => x.toLocaleString("zh-CN"),
    color: "#16ac8e",
  },
  {
    key: "avg",
    name: "净客单价",
    icon: ReceiptText,
    format: money,
    color: "#468bf4",
  },
  {
    key: "rate",
    name: "退款订单率",
    icon: Undo2,
    format: percent,
    color: "#f39244",
  },
] as const;
export function SectionCards({
  r,
  metric,
  choose,
}: {
  r: Report;
  metric?: Metric;
  choose?: (metric: Metric) => void;
}) {
  return (
    <div className="stats">
      {defs.map(({ key, name, icon: Icon, format, color }) => {
        const delta = change(
            r.now[key],
            r.prior?.count ? r.prior[key] : undefined,
            key === "rate",
          ),
          down = delta.startsWith("-");
        const series = r.trend.slice(-16);
        const points =
            (key === "rate" || key === "avg") && series.some((x) => !x.count)
              ? []
              : series.map((x) => x[key]),
          min = points.length ? Math.min(...points) : 0,
          max = points.length ? Math.max(...points) : 0;
        const path = points
          .map(
            (p, i) =>
              (i ? "L" : "M") +
              (1 + (86 * i) / Math.max(1, points.length - 1)) +
              " " +
              (31 - (27 * (p - min)) / (max - min || 1)),
          )
          .join(" ");
        return (
          <Card
            className={
              "kpi" +
              (choose ? " kpi-pick" : "") +
              (metric === key ? " selected-metric" : "")
            }
            key={key}
          >
            {choose && (
              <button
                className="metric-target"
                aria-pressed={metric === key}
                aria-label={"查看" + name + "趋势"}
                onClick={() => choose(key)}
              />
            )}
            <CardHeader>
              <CardDescription>{name}</CardDescription>
              <CardAction>
                <span
                  className="ico"
                  style={{ color, background: color + "15" }}
                >
                  <Icon size={17} />
                </span>
              </CardAction>
              <CardTitle>{format(r.now[key])}</CardTitle>
            </CardHeader>
            <div className="delta">
              {delta === "—" ? (
                <span>暂无可比上期</span>
              ) : r.prior?.[key] === r.now[key] ? (
                <span>较上期持平</span>
              ) : (
                <>
                  <span>较上期</span>
                  <b className={down === (key === "rate") ? "good" : "bad"}>
                    {down ? (
                      <ArrowDownRight size={13} />
                    ) : (
                      <ArrowUpRight size={13} />
                    )}
                    {delta.replace(/^[+-]/, "").replace(" 个百分点", "pp")}
                  </b>
                </>
              )}
              {points.length > 1 && (
                <svg viewBox="0 0 88 36" width="78" height="32" aria-hidden>
                  <defs>
                    <linearGradient id={key} x1="0" x2="0" y1="0" y2="1">
                      <stop stopColor={color} stopOpacity=".22" />
                      <stop offset="100%" stopColor={color} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d={path + " L87 36 L1 36Z"}
                    fill={"url(#" + key + ")"}
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
export function Products({
  items,
  open,
  category,
  clear,
}: {
  items: Report["items"];
  open?: () => void;
  category?: string | null;
  clear?: () => void;
}) {
  return (
    <div className="panel products">
      <div className="panelhead">
        <h2>{open ? "商品销售排行" : "全部商品"}</h2>
        {open && (
          <button className="link" onClick={open}>
            查看全部 <ChevronRight size={15} />
          </button>
        )}
      </div>
      {category && (
        <button
          className="category-chip"
          onClick={clear}
          aria-label="清除品类筛选"
        >
          {category} ×
        </button>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>商品名称</th>
              <th>支付件数</th>
              <th>净销售额</th>
              <th>退款率</th>
            </tr>
          </thead>
          <tbody>
            {items.map((x, i) => {
              const Icon = x.name.includes("耳机")
                ? Headphones
                : x.name.includes("键盘")
                  ? Keyboard
                  : x.name.includes("杯")
                    ? CupSoda
                    : x.name.includes("包")
                      ? Backpack
                      : x.name.includes("椅")
                        ? ShoppingBasket
                        : Package;
              return (
                <tr key={i}>
                  <td>
                    <div className="product">
                      <span
                        className="picon"
                        style={{
                          background: colors[i % 6] + "1c",
                          color: colors[i % 6],
                        }}
                      >
                        <Icon size={18} />
                      </span>
                      <span>
                        {x.name}
                        <small>{x.category}</small>
                      </span>
                    </div>
                  </td>
                  <td>{x.qty}</td>
                  <td>
                    <b>{money(x.net)}</b>
                  </td>
                  <td>{percent(x.rate)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
