"use client";

import { useId, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { type Report, money, percent, plottedValue } from "@/lib/sales";

export type Metric = "net" | "count" | "avg" | "rate";
type Point = {
  day: string;
  label: string;
  prevLabel?: string;
  cur: number | null;
  prev?: number | null;
};

const TITLES: Record<Metric, string> = {
  net: "净销售额趋势",
  count: "支付订单量趋势",
  avg: "净客单价趋势",
  rate: "退款订单率趋势",
};
const DAY_MS = 86_400_000;
const toMs = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fmtBucket = (day: string, step: number, endMs?: number) => {
  if (step <= 1) return day;
  const s = toMs(day);
  const e =
    endMs !== undefined
      ? Math.min(s + (step - 1) * DAY_MS, endMs)
      : s + (step - 1) * DAY_MS;
  return e > s ? `${day} ~ ${toIso(e)}` : day;
};
const fmtTick = (m: Metric, v: number) =>
  m === "net" || m === "avg"
    ? money(Math.round(v))
    : m === "rate"
      ? percent(v)
      : Math.round(v).toLocaleString("zh-CN");
const fmtVal = (m: Metric, v: number) =>
  m === "count" ? `${fmtTick(m, v)} 单` : fmtTick(m, v);
const fmtDelta = (m: Metric, diff: number) => {
  const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
  const abs = Math.abs(diff);
  if (m === "rate") return `${sign}${Number(abs.toFixed(2))} 个百分点`;
  return `${sign}${fmtVal(m, abs)}`;
};

export function Trend({ r, metric }: { r: Report; metric: Metric }) {
  const gradId = `tg-${useId().replace(/:/g, "")}`;
  const hasPrior = Boolean(r.prior) && r.trend.some((d) => d.previous != null);
  const [showPrior, setShowPrior] = useState(true);
  const priorOn = hasPrior && showPrior;

  const step = Math.max(1, r.step || 1);
  const startMs = r.start ? toMs(r.start) : 0;
  const endMs = r.end ? toMs(r.end) : undefined;
  const prevStartMs = r.prevStart ? toMs(r.prevStart) : undefined;

  const data: Point[] = r.trend.map((d) => {
    const prev = d.previous ? plottedValue(d.previous, metric) : undefined;
    const prevDay =
      prev !== undefined && prevStartMs !== undefined
        ? toIso(prevStartMs + (toMs(d.day) - startMs))
        : undefined;
    return {
      day: d.day,
      label: fmtBucket(d.day, step, endMs),
      prevLabel: prevDay
        ? fmtBucket(prevDay, step, toMs(r.prevEnd))
        : undefined,
      cur: plottedValue(d, metric),
      prev,
    };
  });

  const vals = data
    .flatMap((d) =>
      priorOn && d.prev !== undefined ? [d.cur, d.prev] : [d.cur],
    )
    .filter((v): v is number => v != null);
  const allZero = vals.length > 0 && vals.every((v) => v === 0);
  const minVal = vals.length ? Math.min(...vals) : 0;
  const yDomain: [number | "auto", number | "auto"] = allZero
    ? [0, 1]
    : minVal < 0
      ? ["auto", "auto"]
      : [0, "auto"];
  const single = data.length === 1;
  const sparse = data.some(
    (d) => d.cur === null || (priorOn && d.prev === null),
  );

  return (
    <section className="panel trend-panel">
      <div className="panelhead trend-head">
        <h2>{TITLES[metric]}</h2>
        {hasPrior && (
          <button
            type="button"
            className="trend-toggle"
            aria-pressed={showPrior}
            onClick={() => setShowPrior((v) => !v)}
          >
            <span aria-hidden="true" className="prior-swatch" />
            上期对比
          </button>
        )}
      </div>
      {data.length === 0 ? (
        <div className="trend-empty">暂无趋势数据</div>
      ) : (
        <div className="trend-chart">
          <ResponsiveContainer width="100%" height={232}>
            <ComposedChart
              data={data}
              margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7c3aed" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="#7c3aed" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#e2e8f0"
              />
              <XAxis
                dataKey="day"
                tickFormatter={(v: string) => v.slice(r.step > 4 ? 2 : 5)}
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                padding={single ? { left: 20, right: 20 } : undefined}
              />
              <YAxis
                domain={yDomain}
                ticks={allZero ? [0] : undefined}
                allowDecimals={metric !== "count"}
                tickFormatter={(v: number) =>
                  ["net", "avg"].includes(metric) && v >= 1000000
                    ? "¥" +
                      (v / 100).toLocaleString("zh-CN", {
                        notation: "compact",
                        maximumFractionDigits: 1,
                      })
                    : fmtTick(metric, v)
                }
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const pt = payload?.[0]?.payload as Point | undefined;
                  if (!active || !pt) return null;
                  const prev = priorOn ? pt.prev : undefined;
                  return (
                    <div className="trend-tip">
                      <div className="trend-tip-row">
                        <span className="trend-tip-label">
                          <i className="trend-tip-swatch trend-tip-swatch-cur" />
                          {pt.label}
                        </span>
                        <span className="trend-tip-val">
                          {pt.cur === null ? "无订单" : fmtVal(metric, pt.cur)}
                        </span>
                      </div>
                      {prev !== undefined && (
                        <>
                          <div className="trend-tip-row">
                            <span className="trend-tip-label">
                              <i className="trend-tip-swatch trend-tip-swatch-prev" />
                              {pt.prevLabel ?? "上期"}
                            </span>
                            <span className="trend-tip-val">
                              {prev === null ? "无订单" : fmtVal(metric, prev)}
                            </span>
                          </div>
                          <div className="trend-tip-delta">
                            <span>较上期</span>
                            <span className="trend-tip-delta-val">
                              {pt.cur === null || prev === null
                                ? "—"
                                : fmtDelta(metric, pt.cur - prev)}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  );
                }}
              />
              {priorOn && (
                <Line
                  type="monotone"
                  dataKey="prev"
                  stroke="#94a3b8"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                  isAnimationActive={false}
                  dot={
                    single || sparse
                      ? { r: 3.5, fill: "#94a3b8", strokeWidth: 0 }
                      : false
                  }
                  activeDot={{
                    r: 3.5,
                    fill: "#94a3b8",
                    stroke: "#fff",
                    strokeWidth: 2,
                  }}
                  connectNulls={false}
                />
              )}
              <Area
                type="monotone"
                dataKey="cur"
                stroke="#7c3aed"
                strokeWidth={2}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
                dot={
                  single || sparse
                    ? { r: 4, fill: "#7c3aed", strokeWidth: 0 }
                    : false
                }
                activeDot={{
                  r: 4,
                  fill: "#7c3aed",
                  stroke: "#fff",
                  strokeWidth: 2,
                }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {(sparse || step > 1) && (
        <small>
          {step > 1 ? "按 " + step + " 天分组 " : ""}
          {sparse ? "无订单时客单价和退款率留空" : ""}
        </small>
      )}
    </section>
  );
}
