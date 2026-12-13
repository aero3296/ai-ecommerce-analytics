"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Point = { month: string; orders: number; late: number };
type Row = Point & { rate: number | null };

const fmtMonth = (m: string) => m.replace(/^(\d{4})-0?(\d{1,2})$/, "$1年$2月");

export function LateTrend({ points }: { points: Point[] }) {
  const rows: Row[] = points.map((p) => ({
    ...p,
    rate: p.orders ? (p.late * 100) / p.orders : null,
  }));
  const byMonth = new Map(rows.map((p) => [p.month, p]));
  if (!rows.some((r) => r.orders)) {
    return (
      <div
        role="region"
        aria-label="月度晚到率趋势"
        style={{
          height: 228,
          display: "grid",
          placeItems: "center",
          color: "#6b7280",
          fontSize: 13,
        }}
      >
        暂无数据
      </div>
    );
  }
  return (
    <div
      role="region"
      aria-label="月度晚到率趋势"
      style={{ width: "100%", height: 228 }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={rows}
          margin={{ top: 10, right: 12, bottom: 4, left: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="#eceaf6"
          />
          <XAxis
            dataKey="month"
            tickFormatter={(v: string | number) => String(v).slice(2)}
            interval="preserveStartEnd"
            minTickGap={32}
            tick={{ fontSize: 11, fill: "#6b7280" }}
            axisLine={{ stroke: "#e5e7eb" }}
            tickLine={false}
          />
          <YAxis
            width={40}
            domain={[0, "auto"]}
            tickFormatter={(v: number | string) => `${v}%`}
            tick={{ fontSize: 11, fill: "#6b7280" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={({ active, label }) => {
              const r =
                active && label != null
                  ? byMonth.get(String(label))
                  : undefined;
              if (!r) return null;
              return (
                <div
                  style={{
                    background: "#fff",
                    border: "1px solid #e5e7eb",
                    borderRadius: 8,
                    padding: "8px 10px",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
                    fontSize: 12,
                    lineHeight: 1.6,
                    color: "#1f2937",
                  }}
                >
                  <div style={{ fontWeight: 600, marginBottom: 2 }}>
                    {fmtMonth(r.month)}
                  </div>
                  <div>晚到订单 {r.late}</div>
                  <div>订单总数 {r.orders}</div>
                  <div style={{ color: "#6749df", fontWeight: 600 }}>
                    晚到率{" "}
                    {r.rate === null ? "无数据" : `${r.rate.toFixed(1)}%`}
                  </div>
                </div>
              );
            }}
          />
          <Line
            type="linear"
            isAnimationActive={false}
            dataKey="rate"
            stroke="#6749df"
            strokeWidth={2}
            connectNulls={false}
            dot={{ r: 2.5, fill: "#6749df", strokeWidth: 0 }}
            activeDot={{
              r: 4.5,
              fill: "#6749df",
              stroke: "#fff",
              strokeWidth: 2,
            }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
