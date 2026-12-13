"use client";
import { useEffect, useRef, useMemo, useState } from "react";
import {
  ArrowUpRight,
  CheckCheck,
  CodeXml,
  Table2,
  ChartBar,
  Database,
  LoaderCircle,
  Search,
  Sparkles,
  StopCircle,
  Copy,
  ChevronRight,
} from "lucide-react";
import {
  dataset,
  matching,
  type Data,
  type Entry,
  format,
  examples,
  groups,
  metrics,
  ops,
  checkPlan,
  type Plan,
  type Metric,
  type Scope,
} from "@/lib/query";
import { money, type Report } from "@/lib/sales";
import { query } from "@/lib/duck";

import type { Run } from "@/lib/monitor";
type Answer = Awaited<ReturnType<typeof query>> & {
  question: string;
  source: string;
  plan: Plan;
  scope?: Scope;
};
export function QueryDesk({
  r,
  enabled,
  record,
}: {
  r: Report;
  enabled: boolean;
  record: (run: Run) => void;
}) {
  const data = useMemo(() => dataset(r.selected), [r]);
  const cache = useRef(new Map<string, Plan>());
  const [stats, setStats] = useState({
    calls: 0,
    hits: 0,
    tokens: 0,
    unknown: 0,
  });
  const [trace, setTrace] = useState<{ label: string; ms: number }[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const presets = useMemo(() => examples(r.start, r.end), [r]);
  const [question, setQuestion] = useState(""),
    [status, setStatus] = useState(""),
    [error, setError] = useState("");
  const [answer, setAnswer] = useState<Answer>(),
    [view, setView] = useState<"plot" | "table" | "sql">("plot");
  const [copy, setCopy] = useState(false);
  const [detail, setDetail] = useState<Entry>();
  const active = useRef<AbortController | null>(null);
  const editing = useRef<HTMLInputElement>(null);
  async function run(raw: string) {
    const q = raw.trim();
    if (!q || active.current) return;
    const task = new AbortController();
    active.current = task;
    setQuestion(q);
    setError("");
    setView("plot");
    setCopy(false);
    setAnswer(undefined);
    setDetail(undefined);
    setTrace([]);
    const start = performance.now();
    function step(label: string) {
      if (task.signal.aborted) return;
      const ms = Math.round(performance.now() - start);
      setStatus(label);
      setTrace((prev) => [...prev, { label, ms }]);
    }
    const log: Run = {
      at: Date.now(),
      source: "query",
      outcome: "error",
      ms: 0,
      calls: 0,
      input: 0,
      output: 0,
      reported: 0,
      cached: false,
    };
    let custom = false;
    try {
      const demo = presets.find((x) => x.q === q);
      let plan: Plan,
        scope: Scope | undefined,
        source = "本地示例";
      if (demo) {
        plan = demo.plan;
        step("读取本地示例");
      } else {
        const match = data.locate(q);
        custom = true;
        scope = match.scope;
        const saved = cache.current.get(q);
        if (saved) {
          plan = checkPlan(saved, r.start, r.end);
          log.cached = true;
          step("复用已校验的计划");
          source = "复用计划 · 未调用模型";
          setStats((s) => ({ ...s, hits: s.hits + 1 }));
        } else {
          step("模型解析问题");
          const response = await fetch("/api/query", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question: match.masked,
              start: r.start,
              end: r.end,
            }),
            signal: task.signal,
          });
          const body = await response.json();
          const u = body.usage;
          if (body.unsupported) log.outcome = "unsupported";
          if (u) {
            log.calls = u.calls;
            log.reported = u.reported;
            log.input = u.input;
            log.output = u.output;
          }
          if (u)
            setStats((s) => ({
              ...s,
              calls: s.calls + u.calls,
              tokens: s.tokens + u.input + u.output,
              unknown: s.unknown + u.calls - u.reported,
            }));
          if (!response.ok)
            throw Error(body.error || "问题未通过校验，请换个问法。");
          plan = checkPlan(body.plan, r.start, r.end);
          source = body.corrected ? "AI 解析 · 修正一次" : "AI 解析";
          cache.current.set(q, plan);
          if (cache.current.size > 12)
            cache.current.delete(cache.current.keys().next().value!);
        }
        setHistory((h) => [q, ...h.filter((x) => x !== q)].slice(0, 12));
      }
      step("计划已校验 · 加载本地数据");
      const results = await query(data, plan, scope, task.signal, step);
      step("核对通过");
      log.outcome = "success";
      if (!task.signal.aborted)
        setAnswer({ ...results, question: q, source, plan, scope });
    } catch (e) {
      log.reason =
        log.outcome === "unsupported"
          ? "超出查询范围"
          : task.signal.aborted
            ? "已停止"
            : traceReason();
      function traceReason() {
        return log.cached
          ? "本地执行失败"
          : log.calls
            ? "计划或执行失败"
            : "请求未完成";
      }
      if (active.current === task)
        setError(
          task.signal.aborted
            ? "已停止查询。"
            : e instanceof Error
              ? e.message
              : "无法完成查询。",
        );
    } finally {
      if (custom) {
        log.ms = Math.round(performance.now() - start);
        if (task.signal.aborted) log.outcome = "cancelled";
        record(log);
      }
      if (active.current === task) {
        active.current = null;
        setStatus("");
      }
    }
  }
  useEffect(() => {
    void run(presets[0].q);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [presets]);
  const p = answer?.plan;
  const columns = p
    ? [
        ...new Set<Metric>([
          p.metric,
          "net",
          "orders",
          "qty",
          "refund",
          "rate",
          "average",
          "paid",
          "returned",
        ]),
      ]
    : [];
  const max = Math.max(1, ...(p ? answer!.result.map((e) => e[p.metric]) : []));
  return (
    <section className="desk">
      <div className="panel askbox">
        <div className="panelhead">
          <h2>
            <span className="spark">
              <Sparkles size={17} />
            </span>
            用自然语言查订单
          </h2>
          <small className="engine">
            <Database size={13} />
            DuckDB · 本机
          </small>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(question);
          }}
        >
          <Search size={18} />
          <input
            aria-label="查数问题"
            ref={editing}
            maxLength={200}
            value={question}
            onFocus={(e) => e.target.select()}
            placeholder="例如，净销售额超过 5000 元的商品，按净销售额从高到低排列"
            onChange={(e) => setQuestion(e.target.value)}
          />
          {status ? (
            <button
              type="button"
              className="primary"
              onClick={() => active.current?.abort()}
            >
              <StopCircle size={16} />
              停止
            </button>
          ) : (
            <button className="primary" disabled={!question.trim()}>
              查询 <ArrowUpRight size={16} />
            </button>
          )}
        </form>
        <div className="suggest">
          {presets.map((x) => (
            <button key={x.q} disabled={!!status} onClick={() => run(x.q)}>
              {x.q}
            </button>
          ))}
        </div>
        <small>
          {enabled
            ? "自定义问题由模型解析，发送问题和日期范围。"
            : "模型未配置，可先点选示例。"}
          示例不调用模型。订单明细仅在浏览器中计算。
        </small>
        {(stats.calls > 0 || history.length > 0) && (
          <details className="q-history">
            <summary>
              本页查询记录 · 模型 {stats.calls} 次 · 复用 {stats.hits} 次 · 已知{" "}
              {stats.tokens} tokens {stats.unknown > 0 && "（部分用量未知）"}
            </summary>
            {history.map((q) => (
              <button
                key={q}
                className="link"
                disabled={!!status}
                onClick={() => run(q)}
              >
                {q}
              </button>
            ))}
            <button
              className="link"
              disabled={!!status}
              onClick={() => {
                cache.current.clear();
                setHistory([]);
              }}
            >
              清除记录和缓存
            </button>
          </details>
        )}
      </div>
      {!!trace.length && (
        <details className="exec-path">
          <summary>
            查询过程 · {trace.at(-1)?.ms} ms ·{" "}
            {error ? "已停止" : trace.at(-1)?.label}
          </summary>
          {trace.map((s, i) => (
            <div key={i}>
              <span>{s.label}</span>
              <small>+{s.ms} ms</small>
            </div>
          ))}
        </details>
      )}
      {error && (
        <div role="alert" className="panel bad">
          {error}
        </div>
      )}
      {status && (
        <div className="panel running" role="status">
          <LoaderCircle className="spin" />
          {status}…
        </div>
      )}
      {answer && p && (
        <div className="panel output">
          <div className="panelhead">
            <div>
              <h2>
                {groups[p.group]} · {metrics[p.metric]}
              </h2>
              <small>{answer.question}</small>
            </div>
            <div className="switch">
              {(
                [
                  ["plot", "图表", ChartBar],
                  ["table", "明细", Table2],
                  ["sql", "SQL", CodeXml],
                ] as const
              ).map(([id, title, Icon]) => (
                <button
                  key={id}
                  className={view === id ? "chosen" : ""}
                  onClick={() => setView(id)}
                >
                  <Icon size={15} />
                  {title}
                </button>
              ))}
            </div>
          </div>
          <div className="filters">
            <span>{answer.source}</span>
            <span>
              {p.start} 至 {p.end}
            </span>
            {answer.scope && <span>限定 {answer.scope.name}</span>}
            {p.minOrders > 0 && <span>订单 ≥ {p.minOrders} 笔</span>}
            {p.operator !== "none" && (
              <span>
                {metrics[p.metric]} {ops[p.operator]} {p.threshold}
                {p.metric === "rate"
                  ? "%"
                  : ["orders", "qty", "returned"].includes(p.metric)
                    ? ""
                    : " 元"}
              </span>
            )}
            <span>
              {p.sort === "time"
                ? "时间顺序"
                : p.sort === "asc"
                  ? "从低到高"
                  : "从高到低"}{" "}
              · 最多 {p.limit} 组
            </span>
          </div>
          {view === "sql" ? (
            <div className="sql">
              <button
                className="link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(answer.sql);
                    setCopy(true);
                  } catch {
                    setError("浏览器未授权复制，请选中 SQL 手动复制。");
                  }
                }}
              >
                <Copy size={15} />
                {copy ? "已复制" : "复制 SQL"}
              </button>
              <pre>{answer.sql}</pre>
              <small>
                金额使用分，退款订单率使用基点（100 基点 =
                1%）。商品和品类用本地编号表示，数据表仅包含当前看板区间。
              </small>
            </div>
          ) : !answer.result.length ? (
            <div className="running">没有符合条件的分组，请调整筛选条件。</div>
          ) : view === "table" ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>{groups[p.group]}</th>
                    {columns.map((m) => (
                      <th key={m}>{metrics[m]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {answer.result.map((item) => (
                    <tr key={item.bucket}>
                      <td>
                        <button
                          className="link"
                          onClick={() => setDetail(item)}
                        >
                          {data.label(p.group, item.bucket)}
                          <ChevronRight size={14} />
                        </button>
                      </td>
                      {columns.map((m) => (
                        <td key={m}>{format(m, item[m])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="bars">
              <small>点击任意一行查看对应订单</small>
              {answer.result.map((item, i) => (
                <button
                  type="button"
                  className="barrow"
                  title="查看对应订单"
                  key={item.bucket}
                  onClick={() => setDetail(item)}
                >
                  <span title={data.label(p.group, item.bucket)}>
                    {data.label(p.group, item.bucket)}
                  </span>
                  <div>
                    <div
                      style={{
                        width: (item[p.metric] * 100) / max + "%",
                        background: i === 0 ? "#6b50e6" : "#a696f7",
                      }}
                    />
                  </div>
                  <b>{format(p.metric, item[p.metric])}</b>
                </button>
              ))}
            </div>
          )}
          <div className="verified">
            <span className="good">
              <CheckCheck size={16} />
              已与订单汇总核对
            </span>
            <small>
              {answer.result.length} 组结果 · 本地用时 {answer.elapsed} ms
            </small>
          </div>
        </div>
      )}
      {detail && answer && (
        <OrderProof
          data={data}
          report={r}
          answer={answer}
          item={detail}
          close={() => setDetail(undefined)}
        />
      )}
      <div className="panel queryhelp">
        <h2>可查询范围</h2>
        <p>
          每次按商品、品类、支付日期或星期分组，选择一个主指标。可指定一个商品或品类全名，筛选最低订单量和主指标阈值，最多显示
          50 组。仅统计有交易的日期。
        </p>
        <p>
          “已核对”表示 SQL
          和独立计算对同一组条件得出了相同结果。请检查上方条件是否符合问题原意。
        </p>
        <button
          className="link"
          onClick={() => {
            setQuestion(
              "哪些商品的净销售额超过 1000 元？按净销售额降序取前 5 名",
            );
            editing.current?.focus();
          }}
        >
          填入自定义问题 <ChevronRight size={14} />
        </button>
      </div>
    </section>
  );
}
function OrderProof({
  report,
  answer,
  item,
  data,
  close,
}: {
  report: Report;
  answer: Answer;
  item: Entry;
  data: Data;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, move] = useState(0);
  const [refund, filter] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const source = useMemo(
    () =>
      Array.from(matching(data, answer.plan, answer.scope))
        .filter((x) => x.bucket === item.bucket)
        .map((x) => report.selected[x.i]),
    [data, answer, item, report],
  );
  const list = refund ? source.filter((x) => x.refund > 0) : source;
  const pages = Math.max(1, Math.ceil(list.length / 10));
  return (
    <dialog
      className="orderproof"
      ref={ref}
      onClose={close}
      aria-label="对应订单明细"
    >
      <div className="panelhead">
        <h2>{data.label(answer.plan.group, item.bucket)} · 对应订单</h2>
        <button className="link" onClick={() => ref.current?.close()}>
          关闭
        </button>
      </div>
      <div className="filters">
        <span>净销售额 {money(item.net)}</span>
        <span>订单 {item.orders} 笔</span>
        <span>退款订单 {item.returned} 笔</span>
        <span>退款率 {format("rate", item.rate)}</span>
      </div>
      <div className="tools">
        <small>
          {answer.plan.start} 至 {answer.plan.end} · 共 {list.length} 行明细
        </small>
        <label>
          <input
            type="checkbox"
            checked={refund}
            onChange={(e) => {
              move(0);
              filter(e.target.checked);
            }}
          />{" "}
          只看退款明细
        </label>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {["订单号", "支付日期", "商品", "实付", "退款", "净额"].map(
                (name) => (
                  <th key={name}>{name}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {list.slice(index * 10, index * 10 + 10).map((row, i) => (
              <tr key={i}>
                <td>{row.id}</td>
                <td>{row.date}</td>
                <td>{row.name}</td>
                <td>{money(row.paid)}</td>
                <td>{money(row.refund)}</td>
                <td>{money(row.paid - row.refund)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p>没有符合条件的明细。</p>}
      </div>
      <div className="pager">
        <button disabled={!index} onClick={() => move(index - 1)}>
          上一页
        </button>
        {index + 1} / {pages}
        <button disabled={index + 1 >= pages} onClick={() => move(index + 1)}>
          下一页
        </button>
      </div>
    </dialog>
  );
}
