"use client";

import { useState } from "react";
import { estimate, summarize, type Run } from "@/lib/monitor";

type SourceFilter = "all" | Run["source"];

const FILTERS: ReadonlyArray<[SourceFilter, string]> = [
  ["all", "全部"],
  ["ask", "问答"],
  ["query", "查询"],
];
const SOURCE_TEXT: Record<Run["source"], string> = {
  ask: "问答",
  query: "查询",
};
const OUTCOME_TEXT: Record<Run["outcome"], string> = {
  success: "成功",
  unsupported: "不支持",
  error: "错误",
  cancelled: "已取消",
  fallback: "降级",
};
const HEADERS = [
  "时间",
  "来源",
  "结果",
  "耗时",
  "调用/上报",
  "输入/输出",
  "缓存",
  "原因",
];

const fmtNum = (n: number) => n.toLocaleString("zh-CN");
const fmtPct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
const fmtTime = (ms: number) =>
  Number.isFinite(ms)
    ? new Date(ms).toLocaleTimeString("zh-CN", { hour12: false })
    : "—";
const safeReason = (raw?: string) =>
  raw
    ?.replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, 120) || "—";

export function Monitor({ runs, clear }: { runs: Run[]; clear: () => void }) {
  const [filter, setFilter] = useState<SourceFilter>("all");
  const visible =
    filter === "all" ? runs : runs.filter((r) => r.source === filter);
  const stats = summarize(visible);
  const [priceIn, setIn] = useState(""),
    [priceOut, setOut] = useState("");
  const cost = estimate(stats, priceIn, priceOut);
  const cards = [
    {
      label: "请求成功率",
      val: fmtPct(stats.success, stats.total),
      meta: `成功 ${fmtNum(stats.success)} / 总计 ${fmtNum(stats.total)}`,
      warn: false,
    },
    {
      label: "模型调用次数",
      val: fmtNum(stats.calls),
      meta: `未上报 ${fmtNum(stats.missing)} 次`,
      warn: stats.missing > 0,
    },
    {
      label: "输入 / 输出用量",
      val: `${fmtNum(stats.input)} / ${fmtNum(stats.output)}`,
      meta: `总计 ${fmtNum(stats.input + stats.output)}`,
      warn: false,
    },
    {
      label: "P95 延迟与缓存",
      val: visible.some((x) => x.outcome !== "cancelled")
        ? `${fmtNum(Math.round(stats.p95))} ms`
        : "—",
      meta: `缓存命中 ${fmtPct(stats.hits, stats.queries)}（${fmtNum(stats.hits)}/${fmtNum(stats.queries)}）`,
      warn: false,
    },
  ];

  return (
    <div className="mon-page">
      <div className="mon-head">
        <div>
          <p className="mon-sub">
            保留最近 100 条 · 刷新后清空 · 不记录提问与回答
          </p>
        </div>
        <div className="mon-controls">
          <div className="mon-tabs" role="group" aria-label="来源筛选">
            {FILTERS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                className={filter === id ? "mon-tab mon-tab-on" : "mon-tab"}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="mon-clear"
            onClick={clear}
            disabled={runs.length === 0}
          >
            清空记录
          </button>
        </div>
      </div>

      <section className="mon-grid" aria-label="关键指标">
        {cards.map((c) => (
          <article key={c.label} className="panel mon-card">
            <span className="mon-label">{c.label}</span>
            <strong className="mon-val">{c.val}</strong>
            <span className={c.warn ? "mon-meta mon-warn" : "mon-meta"}>
              {c.meta}
            </span>
          </article>
        ))}
      </section>

      <details className="panel mon-cost">
        <summary>
          费用估算 ·{" "}
          {stats.missing
            ? "用量不完整"
            : cost === null
              ? "填写每百万 tokens 单价"
              : "约 ¥" + cost.toFixed(6)}
        </summary>
        <div className="mon-price">
          <label>
            输入单价（元）
            <input
              inputMode="decimal"
              value={priceIn}
              onChange={(e) => setIn(e.target.value)}
            />
          </label>
          <label>
            输出单价（元）
            <input
              inputMode="decimal"
              value={priceOut}
              onChange={(e) => setOut(e.target.value)}
            />
          </label>
        </div>
        <small>
          仅统计当前筛选，按统一单价估算，未计供应商优惠。调用或用量可能因中断漏报，请以账单为准。
        </small>
      </details>
      <section className="panel mon-section" aria-label="最近记录">
        <div className="mon-sec-head">
          <h2 className="mon-sec-title">最近记录</h2>
          <span className="mon-meta">共 {fmtNum(visible.length)} 条</span>
        </div>
        {visible.length === 0 ? (
          <p className="mon-empty">
            暂无记录。可在经营助手或智能查数中发送自定义问题。
          </p>
        ) : (
          <div className="mon-wrap">
            <table className="mon-table">
              <thead>
                <tr>
                  {HEADERS.map((h) => (
                    <th key={h} className="mon-th">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => (
                  <tr key={`${r.at}-${r.source}-${i}`} className="mon-row">
                    <td className="mon-td mon-num">{fmtTime(r.at)}</td>
                    <td className="mon-td">{SOURCE_TEXT[r.source]}</td>
                    <td className="mon-td">
                      <span className={`mon-tag mon-tag-${r.outcome}`}>
                        {OUTCOME_TEXT[r.outcome]}
                      </span>
                    </td>
                    <td className="mon-td mon-num">
                      {fmtNum(Math.round(r.ms))} ms
                    </td>
                    <td className="mon-td mon-num">
                      {fmtNum(r.calls)} / {fmtNum(r.reported)}
                    </td>
                    <td className="mon-td mon-num">
                      {fmtNum(r.input)} / {fmtNum(r.output)}
                    </td>
                    <td className="mon-td">
                      {r.source === "ask" ? "—" : r.cached ? "命中" : "未命中"}
                    </td>
                    <td className="mon-td mon-reason">
                      {safeReason(r.reason)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <small className="mon-meta">
        成功率按全部请求计算。P95 表示 95%
        的非取消请求在此时间内完成。命中率仅统计自定义查数。一次问答可能触发两次模型调用。
      </small>
    </div>
  );
}
