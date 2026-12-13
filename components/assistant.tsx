"use client";
import { useEffect, useState, useMemo, useRef } from "react";
import {
  Sparkles,
  Check,
  ArrowUp,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  Square,
  RotateCcw,
  Lightbulb,
  LoaderCircle,
  TableProperties,
} from "lucide-react";
import {
  snapshot,
  mask,
  display,
  digest,
  names,
  type Tool,
  type Fact,
} from "@/lib/insights";
import { type Report } from "@/lib/sales";

import type { Run } from "@/lib/monitor";
type Turn = {
  elapsed?: number;
  trace: { label: string; ms: number }[];
  question: string;
  q: string;
  topic?: Tool;
  focus?: string;
  steps: Tool[];
  facts: Fact[];
  status: string;
  mode: string;
  advice: string;
  note: string;
  aborted?: boolean;
};
const prompts = [
  "净销售额是多少？",
  "有多少笔订单？",
  "客单价是多少？",
  "退款情况如何？",
  "哪款商品卖得最好？",
  "哪个品类贡献最高？",
  "与上期相比如何？",
  "哪天销售额最高？",
];
const diagnose = "拆解净销售额变化，找出下滑最多的三款商品，并分析退款影响";
const modeLabel: Record<string, string> = {
  model: "AI 工具调用",
  offline: "本地规则",
  fallback: "本地回退",
};

export function useConversation(r: Report, record: (run: Run) => void) {
  const data = useMemo(() => snapshot(r), [r]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  function clear() {
    controller.current?.abort();
    controller.current = null;
    setTurns([]);
    setBusy(false);
  }
  useEffect(() => {
    clear();
    return () => controller.current?.abort();
  }, [data]);
  async function ask(raw: string) {
    const question = raw.trim();
    if (!question || controller.current) return;
    const pending = new AbortController();
    controller.current = pending;
    setBusy(true);
    const q = mask(question, data.labels);
    const start = performance.now(),
      elapsed = () => Math.round(performance.now() - start);
    const usage = { calls: 0, input: 0, output: 0, reported: 0 };
    const t: Turn = {
      trace: [
        {
          label:
            r.start + " 至 " + r.end + " · 本期 " + r.now.count + " 笔订单",
          ms: 0,
        },
      ],
      question,
      q,
      steps: [],
      facts: [],
      status: "正在读取汇总指标",
      mode: "",
      advice: "",
      note: "",
    };
    const prev = turns.slice(-11);
    const render = () => {
      if (controller.current === pending) setTurns([...prev, { ...t }]);
    };
    render();
    const history = prev
      .filter((x) => x.topic && !x.aborted)
      .slice(-6)
      .map(({ topic, focus, q }) => ({ topic, focus, q }));
    try {
      const res = await fetch("/api/ask", {
        signal: pending.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history, data: data.data }),
      });
      if (!res.ok || !res.body) throw Error("request failed");
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "",
        complete = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";
        for (const frame of frames) {
          if (!frame.startsWith("data: ")) continue;
          const ev = JSON.parse(frame.slice(6));
          switch (ev.type) {
            case "usage":
              usage.calls = ev.calls;
              usage.input = ev.input;
              usage.output = ev.output;
              usage.reported = ev.reported;
              break;
            case "progress":
              t.trace = [...t.trace, { label: ev.message, ms: elapsed() }];
              t.status = ev.message;
              break;
            case "step":
              t.steps = [...t.steps, ev.tool];
              t.status = names[ev.tool as Tool];
              break;
            case "fact":
              t.trace = [
                ...t.trace,
                {
                  label: names[ev.tool as Tool] + " · 完成计算",
                  ms: elapsed(),
                },
              ];
              t.facts = [...t.facts, ev];
              break;
            case "result":
              t.topic = ev.topic;
              t.focus = ev.focus;
              t.mode = ev.mode;
              t.note = ev.reason;
              break;
            case "delta":
              t.advice += ev.text;
              break;
            case "notice":
              t.note = ev.message;
              break;
            case "done":
              complete = true;
              break;
            case "failure":
              throw Error("failed");
          }
          render();
        }
      }
      if (!complete) throw Error("interrupted");
    } catch {
      t.aborted = true;
      t.note = pending.signal.aborted
        ? "已停止本次分析。"
        : "连接中断或输入有误，请重试。";
    } finally {
      t.elapsed = elapsed();
      if (usage.calls > 0 || t.aborted)
        record({
          source: "ask",
          at: Date.now(),
          ms: t.elapsed,
          ...usage,
          cached: false,
          outcome: pending.signal.aborted
            ? "cancelled"
            : t.aborted
              ? "error"
              : t.mode === "fallback"
                ? "fallback"
                : t.topic === "unknown"
                  ? "unsupported"
                  : t.note
                    ? "fallback"
                    : "success",
          reason: t.note || undefined,
        });
      if (controller.current === pending) {
        t.status = "";
        render();
        controller.current = null;
        setBusy(false);
      }
    }
  }
  return {
    turns,
    busy,
    clear,
    ask,
    cancel: () => controller.current?.abort(),
    labels: data.labels,
  };
}
type Conversation = ReturnType<typeof useConversation>;

function Evidence({
  fact,
  labels,
}: {
  fact: Fact;
  labels: Record<string, string>;
}) {
  const rows = fact.rows;
  if (!rows.length) return null;
  return (
    <div className="proof">
      <div className="proof-label">{names[fact.tool]}</div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {fact.columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td
                    key={j}
                    className={
                      v.startsWith("−")
                        ? "bad"
                        : v.startsWith("+")
                          ? "good"
                          : ""
                    }
                  >
                    {display(v, labels)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export function Quick({ r, open }: { r: Report; open: (q?: string) => void }) {
  const [q, set] = useState("");
  return (
    <section className="panel assistant">
      <div className="panelhead">
        <h2>
          <span className="spark">
            <Sparkles size={17} />
          </span>
          AI 经营助手
        </h2>
        <small className="status">指标摘要</small>
      </div>
      <div className="insights">
        <strong>本期经营摘要</strong>
        <p>{digest(r)}</p>
        <p>按商品拆分销售变化，核对实付金额和退款分别带来的影响。</p>
      </div>
      <div className="suggest">
        {["哪款商品卖得最好？", "拆解净销售额变化"].map((x) => (
          <button key={x} onClick={() => open(x)}>
            {x}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) open(q);
        }}
      >
        <input
          aria-label="经营问题"
          maxLength={200}
          value={q}
          onChange={(e) => set(e.target.value)}
          placeholder="询问销售、退款或商品表现…"
        />
        <button className="send" disabled={!q.trim()} aria-label="发送问题">
          <ArrowUp size={17} />
        </button>
      </form>
      <button className="link more" onClick={() => open()}>
        进入经营助手 <ChevronRight size={14} />
      </button>
    </section>
  );
}

export function Assistant({
  r,
  chat,
  openQuery,
  enabled,
}: {
  r: Report;
  chat: Conversation;
  openQuery: () => void;
  enabled: boolean;
}) {
  const { turns, labels, busy, clear, cancel, ask } = chat;
  const [q, set] = useState("");
  const latest = turns.at(-1);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = area.current,
      last = box?.lastElementChild;
    if (!box || !last || !latest) return;
    const top =
      last.getBoundingClientRect().top -
      box.getBoundingClientRect().top +
      box.scrollTop;
    box.scrollTop = Math.max(0, top - 12);
  }, [turns.length, latest?.facts.length, latest?.advice, latest?.status]);
  const range = r.start + " 至 " + r.end;
  const back = r.prior ? r.prevStart + " 至 " + r.prevEnd : "无完整对比期";
  function send(x: string) {
    if (!busy && x.trim()) {
      set("");
      void ask(x);
    }
  }
  return (
    <div className="workspace">
      <section className="panel dialogue">
        <div className="panelhead">
          <h2>
            <span className="spark">
              <Sparkles size={17} />
            </span>
            经营分析对话
          </h2>
          <button
            disabled={busy || !turns.length}
            onClick={clear}
            className="link"
          >
            <RotateCcw size={14} />
            新对话
          </button>
        </div>
        <div ref={area} className="history" aria-live="polite">
          {!turns.length && (
            <div className="emptychat">
              <h2>哪些商品影响了销售额？</h2>
              <p>{digest(r)}</p>
              <button className="starter" onClick={() => send(diagnose)}>
                <span>
                  <strong>拆解销售变化</strong>
                  <small>对比两个周期，查看拖累最大的商品与退款影响</small>
                </span>
                <ArrowUpRight size={20} />
              </button>
              <button className="starter" onClick={() => send("生成经营报告")}>
                <span>
                  <strong>生成经营报告</strong>
                  <small>汇总交易、退款和畅销商品，并给出核查方向</small>
                </span>
                <ArrowUpRight size={20} />
              </button>
            </div>
          )}
          {turns.map((turn, i) => (
            <article className="turn" key={i}>
              <div className="bubble">{turn.question}</div>
              <div className="insights">
                <div className="turntitle">
                  <Sparkles size={15} />
                  <strong>{turn.topic ? names[turn.topic] : "经营助手"}</strong>
                  <small>
                    {modeLabel[turn.mode]}{" "}
                    {turn.status && (
                      <>
                        <LoaderCircle size={14} className="spin" />
                        {turn.status}
                      </>
                    )}
                  </small>
                </div>
                <details className="exec-path">
                  <summary>
                    分析过程 ·{" "}
                    {turn.elapsed === undefined
                      ? "进行中"
                      : (turn.aborted ? "已中断 · " : "") +
                        turn.elapsed +
                        " ms"}
                  </summary>
                  {turn.trace.map(({ label, ms }, i) => (
                    <div key={i}>
                      <span>{label}</span>
                      <small>+{ms} ms</small>
                    </div>
                  ))}
                  {turn.advice && <div>已收到核查建议</div>}
                </details>
                <div className="steps">
                  {turn.steps.map((k) => (
                    <span key={k}>
                      {turn.facts.some((f) => f.tool === k) ? (
                        <Check size={12} />
                      ) : (
                        <LoaderCircle size={12} />
                      )}
                      {names[k]}
                    </span>
                  ))}
                </div>
                {turn.facts.map((f) => (
                  <p key={f.tool}>{display(f.text, labels)}</p>
                ))}
                {turn.facts
                  .find((f) => f.tool === "drivers" && f.rows.length > 0)
                  ?.rows.map(([key, _, __, delta]) => (
                    <div key={key} className="factor">
                      <span>{display(key, labels)}</span>
                      <b className={delta.startsWith("−") ? "bad" : "good"}>
                        {delta}
                      </b>
                    </div>
                  ))}
                {turn.advice && (
                  <div className="tip">
                    <Lightbulb size={16} />
                    <div>
                      <b>AI 核查建议</b>　{turn.advice}
                    </div>
                  </div>
                )}
                {turn.note && <p className="bad">{turn.note}</p>}
                {turn.facts.some((f) => f.rows.length > 0) && (
                  <details className="trace">
                    <summary>
                      <TableProperties size={15} />
                      查看计算依据 · {range}
                    </summary>
                    <small>上期　{back}</small>
                    {turn.facts.map((f) => (
                      <Evidence key={f.tool} fact={f} labels={labels} />
                    ))}
                  </details>
                )}
              </div>
            </article>
          ))}
        </div>
        <div className="composer">
          <div className="suggest">
            {(latest?.focus
              ? ["它的退款情况呢？", "它的支付件数呢？", "拆解净销售额变化"]
              : ["拆解净销售额变化", "哪款商品卖得最好？", "退款情况如何？"]
            ).map((x) => (
              <button key={x} disabled={busy} onClick={() => send(x)}>
                {x}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) send(q);
            }}
          >
            <input
              maxLength={200}
              aria-label="经营问题"
              placeholder="输入问题，或追问上面的商品…"
              value={q}
              onChange={(e) => set(e.target.value)}
            />
            {busy ? (
              <button
                type="button"
                aria-label="停止分析"
                onClick={cancel}
                className="send"
              >
                <Square size={13} />
              </button>
            ) : (
              <button
                aria-label="发送问题"
                className="send"
                disabled={!q.trim()}
              >
                <ArrowUp size={18} />
              </button>
            )}
          </form>
          <small>
            {enabled
              ? "模型会收到问题、近期对话和工具汇总。请勿输入敏感信息。"
              : "未配置模型，使用本地规则和分析工具。"}
            切换日期会清空对话。
          </small>
        </div>
      </section>
      <section className="panel rail">
        <h2>本次分析范围</h2>
        <p>本期</p>
        <b>{range}</b>
        <p>上期</p>
        <b>{back}</b>
        <div className="ruleline">
          净销售额变动 = 实付变动 −
          退款变动。订单数据可解释金额差异，无法直接证明流量或促销原因。
        </div>
        <button className="queryShortcut" onClick={openQuery}>
          按条件查数 · SQL <ArrowUpRight size={14} />
        </button>
        <h2>常用问题</h2>
        {[...prompts, "生成经营报告"].map((x) => (
          <button key={x} onClick={() => send(x)} disabled={busy}>
            {x}
            <ArrowDownRight size={14} />
          </button>
        ))}
      </section>
    </div>
  );
}
