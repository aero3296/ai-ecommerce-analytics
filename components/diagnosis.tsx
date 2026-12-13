"use client";
import { useState, useEffect, useRef } from "react";
import {
  Activity,
  ArrowUpRight,
  ChevronRight,
  Printer,
  Archive,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { type Report, type Row, money, percent, totals } from "@/lib/sales";
import type { Diagnosis } from "@/lib/diagnosis";
import type { useConversation } from "./assistant";

type Saved = {
  id: number;
  title: string;
  start: string;
  end: string;
  created: string;
  text: string;
};
const signed = (v: number) =>
  (v < 0 ? "−" : v > 0 ? "+" : "") + money(Math.abs(v));
const compare = (r: Report) =>
  !r.prior
    ? "没有完整上期"
    : Math.min(r.now.count, r.prior.count) < 30
      ? "两期订单样本不足"
      : !r.prior.net
        ? "上期净额为零"
        : "两期指标未触发预警";
const rankName = (x: Diagnosis["categories"][number]) =>
  x.name + ("category" in x ? " · " + x.category : "");

export function Pulse({
  d,
  r,
  open,
}: {
  d: Diagnosis;
  r: Report;
  open: () => void;
}) {
  return (
    <button
      className={"pulse panel " + (d.alerts.length ? "warn" : "")}
      onClick={open}
    >
      <Activity size={18} />
      <b>经营诊断</b>
      <span>
        {d.alerts[0]?.title ?? compare(r)}
        {d.alerts.length > 1 ? " · 共 " + d.alerts.length + " 项需关注" : ""}
      </span>
      <strong>
        查看分析 <ChevronRight size={15} />
      </strong>
    </button>
  );
}

export function DiagnosisPage({
  d,
  r,
  rows,
  chat,
  enabled,
  source,
  renderRows,
}: {
  d: Diagnosis;
  r: Report;
  rows: Row[];
  chat: ReturnType<typeof useConversation>;
  enabled: boolean;
  source: string;
  renderRows: (rows: Row[]) => React.ReactNode;
}) {
  const [byCat, setByCat] = useState(false),
    [direction, setDirection] = useState<"down" | "up">(
      d.products.some((x) => x.delta < 0) ? "down" : "up",
    );
  const [proof, setProof] = useState<{
      label: string;
      filter: (v: Row) => boolean;
    }>(),
    [past, setPast] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  function show(label: string, filter: (v: Row) => boolean, prior = false) {
    setProof({ label, filter });
    setPast(prior);
    modal.current?.showModal();
  }
  const subset = proof
    ? (past
        ? rows.filter((x) => x.date >= r.prevStart && x.date <= r.prevEnd)
        : r.selected
      ).filter(proof.filter)
    : [];
  const { alerts, bridge: b } = d;
  const n = r.now,
    p = r.prior;
  const delta = p ? n.net - p.net : 0;
  const list = byCat ? d.categories : d.products;
  const ranked = (
    direction === "down"
      ? list.filter((x) => x.delta < 0)
      : list.filter((x) => x.delta > 0).reverse()
  ).slice(0, 8);
  const question =
    "生成经营诊断报告，拆解净销售额变化、商品贡献和退款影响，给出核查建议";
  const turn = chat.turns.findLast((t) => t.question === question);
  const title =
    (source || "示例店铺").slice(0, 55) +
    " · " +
    (r.trend.length === 7 && r.step === 1 ? "经营周报" : "经营诊断报告");
  const bridges = b
    ? ([
        ["实付变化", b.paid],
        ["退款影响", b.refundImpact],
        ...(b.volume !== null && b.basket !== null
          ? [
              ["订单量影响", b.volume],
              ["客单价影响", b.basket],
            ]
          : []),
      ] as [string, number][])
    : [];
  const summary = [
    title,
    r.start + " 至 " + r.end,
    "净销售额 " +
      money(n.net) +
      "　订单 " +
      n.count +
      " 笔　净客单价 " +
      money(n.avg) +
      "　退款订单率 " +
      percent(n.rate),
    p
      ? "上期 " +
        r.prevStart +
        " 至 " +
        r.prevEnd +
        "　净额 " +
        money(p.net) +
        "　变化 " +
        signed(delta)
      : compare(r),
    ...bridges.map(([label, v]) => label + "　" + signed(v)),
    ...(bridges.length === 4
      ? ["实付与退款、订单量与客单价是两种拆解，不能相加。"]
      : []),
    "",
    "重点核查",
    ...(alerts.length
      ? alerts.map((a) => a.title + "。" + a.detail + a.action)
      : [compare(r)]),
    ...[
      ["商品", d.products],
      ["品类", d.categories],
    ].flatMap(([label, items]) => {
      const rows = items as Diagnosis["categories"];
      return rows.length
        ? [
            "",
            label + "净额变动（按绝对金额取前五）",
            ...[...rows]
              .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
              .slice(0, 5)
              .map((x) => rankName(x) + "　" + signed(x.delta)),
          ]
        : [];
    }),
    "",
    turn?.advice
      ? "AI 核查建议\n" + turn.advice
      : "请结合订单和售后记录复核，现有数据无法确认经营原因。",
  ].join("\n");
  const [saved, setSaved] = useState<Saved[]>([]),
    [message, setMessage] = useState(""),
    [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string>("");
  const report = useRef<HTMLDialogElement>(null);
  function open(text: string) {
    setPreview(text);
    report.current?.showModal();
  }
  async function archive(method: "GET" | "POST" | "DELETE", id?: number) {
    setSaving(true);
    setMessage("");
    try {
      if (method !== "GET") {
        const result = await fetch("/api/reports", {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            method === "POST"
              ? { title, start: r.start, end: r.end, text: summary }
              : { id },
          ),
        });
        if (!result.ok) throw Error();
        setMessage(method === "POST" ? "报告已保存" : "报告已删除");
      }
      const res = await fetch("/api/reports", { cache: "no-store" });
      if (!res.ok) throw Error();
      setSaved((await res.json()).reports);
    } catch {
      setMessage("本机报告库暂时不可用，请刷新确认存档状态。");
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    void archive("GET");
  }, []);
  return (
    <div className="diagnostics">
      <section className="panel diag-hero">
        <div className="diag-actions">
          <b>
            <Activity size={17} />{" "}
            {alerts.length ? alerts.length + " 项需关注" : "经营概况"}
          </b>
          <button className="link" onClick={() => open(summary)}>
            <Printer size={15} />
            预览与导出
          </button>
        </div>
        <h2>
          {p
            ? delta === 0
              ? "净销售额与上期持平"
              : "净销售额较上期" +
                (delta > 0 ? "增加 " : "减少 ") +
                money(Math.abs(delta))
            : "本期净销售额 " + money(n.net)}
        </h2>
        <p>
          {p
            ? "本期 " +
              money(n.net) +
              "　/　上期 " +
              money(p.net) +
              "　·　" +
              r.prevStart +
              " 至 " +
              r.prevEnd
            : "当前时段没有完整上期。可尝试选择更短的统计时段。"}
        </p>
        {b && (
          <div className="bridges">
            {bridges.map(([label, v]) => (
              <div key={label}>
                <small>{label}</small>
                <strong className={v < 0 ? "loss" : "gain"}>{signed(v)}</strong>
              </div>
            ))}
          </div>
        )}
        {b && (
          <small>
            {bridges.length === 4
              ? "每两项为一组，分别解释同一笔净额变化。按上期客单价计算订单量影响，剩余差额计入客单价影响。"
              : "上期无订单，仅拆解实付与退款。"}
          </small>
        )}
      </section>
      <div className="pair">
        <section className="panel diag-drivers">
          <div className="panelhead">
            <h2>净额变化来源</h2>
            <div className="switch">
              {["商品", "品类"].map((v, i) => (
                <button
                  key={v}
                  className={byCat === !!i ? "chosen" : ""}
                  onClick={() => setByCat(!!i)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div className="diag-actions">
            <button
              className="link"
              onClick={() => setDirection(direction === "down" ? "up" : "down")}
            >
              {direction === "down" ? "下滑" : "增长"}金额前 8 · 切换到
              {direction === "down" ? "增长" : "下滑"}
            </button>
            <small>点击查看两期明细</small>
          </div>
          {ranked.map((x, i) => (
            <button
              className="impact"
              key={i}
              onClick={() =>
                show(
                  rankName(x),
                  (row) =>
                    "category" in x
                      ? row.category === x.category && row.name === x.name
                      : row.category === x.name,
                  x.now === 0 && x.before > 0,
                )
              }
            >
              <span>
                {x.name}
                <small>
                  {"category" in x ? String(x.category) + " · " : ""}
                  {money(x.before)} → {money(x.now)}
                </small>
              </span>
              <span className="meter">
                <i
                  style={{
                    width: (100 * x.delta) / ranked[0].delta + "%",
                    background: x.delta < 0 ? "#ef876a" : "#30b39c",
                  }}
                />
              </span>
              <b className={x.delta < 0 ? "loss" : "gain"}>{signed(x.delta)}</b>
              <ChevronRight size={14} />
            </button>
          ))}
          {!ranked.length && (
            <p>{p ? "没有符合当前方向的变动。" : "上期数据不足，暂不拆解。"}</p>
          )}
        </section>
        <section className="panel diag-alerts">
          <h2>异常提醒</h2>
          {alerts.map((a) => (
            <article key={a.day || a.kind}>
              <b>
                <TriangleAlert size={16} />
                {a.title}
              </b>
              <p>
                {a.detail}
                {a.action}
              </p>
              <button
                className="link"
                onClick={() =>
                  show(a.title, (x) =>
                    a.day
                      ? x.date === a.day
                      : a.kind === "rate"
                        ? x.refund > 0
                        : true,
                  )
                }
              >
                {a.kind === "rate" ? "查看退款明细" : "查看订单明细"}
                <ArrowUpRight size={15} />
              </button>
            </article>
          ))}
          {!alerts.length && (
            <p>{compare(r)}。当前区间未发现满足规则的异常。</p>
          )}
          <details>
            <summary>检测规则与限制</summary>两期各至少 30 单时，净额下降至少 5%
            或退款订单率增加至少 1
            个百分点触发提醒。日波动要求区间内连续八天每天至少 10
            单，较此前七天均值偏离至少 30% 且达到 2.5
            个样本标准差。仅逐日统计时检测，最多展示偏离最大的三天。提醒仅供排查。
          </details>
        </section>
      </div>
      <section className="panel">
        <div className="panelhead">
          <h2>
            <Sparkles size={17} /> 核查建议
          </h2>
          <button
            className="primary"
            disabled={!enabled || chat.busy}
            onClick={() => chat.ask(question)}
          >
            {chat.busy ? "分析中…" : turn ? "重新生成" : "生成 AI 建议"}
          </button>
        </div>
        <p>
          {turn?.advice ||
            turn?.status ||
            turn?.note ||
            (enabled
              ? "点击后由经营助手根据汇总指标给出建议，可能产生模型费用。"
              : "未配置模型，仍可查看诊断和导出报告。")}
        </p>
      </section>
      <section className="panel archive">
        <div className="panelhead">
          <h2>
            <Archive size={17} />
            本机报告库
          </h2>
          <button
            className="link"
            disabled={saving || chat.busy}
            onClick={() => archive("POST")}
          >
            保存本期报告
          </button>
        </div>
        <p>
          仅手动保存摘要、商品名称及建议到本机 SQLite，显示最近 30
          份。不会存入订单明细。
        </p>
        <span role="status">{message}</span>
        {saved.map((x) => (
          <div className="record" key={x.id}>
            <button onClick={() => open(x.text)}>
              {x.title}
              <small>
                {x.start} 至 {x.end} · 保存于{" "}
                {new Date(x.created).toLocaleString("zh-CN")}
              </small>
            </button>
            <button
              disabled={saving}
              className="link"
              onClick={() => {
                if (confirm("删除这份已保存的报告？"))
                  void archive("DELETE", x.id);
              }}
            >
              删除
            </button>
          </div>
        ))}
      </section>
      <dialog ref={modal} aria-label="诊断证据" className="evidence">
        <div className="panelhead">
          <h2>{proof?.label}</h2>
          <button aria-label="关闭明细" onClick={() => modal.current?.close()}>
            <X />
          </button>
        </div>
        <div className="diag-actions">
          <div className="switch">
            <button
              className={past ? "" : "chosen"}
              onClick={() => setPast(false)}
            >
              本期
            </button>
            {p && !alerts.some((a) => a.day && a.title === proof?.label) && (
              <button
                className={!past ? "" : "chosen"}
                onClick={() => setPast(true)}
              >
                上期
              </button>
            )}
          </div>
          <small>
            {totals(subset).count} 笔去重订单 · 退款{" "}
            {money(totals(subset).refund)}
          </small>
        </div>
        {proof && <div key={proof.label + past}>{renderRows(subset)}</div>}
      </dialog>
      <dialog ref={report} className="printout" aria-label="报告预览">
        <div className="panelhead">
          <button className="link" onClick={() => window.print()}>
            打印 / 保存 PDF
          </button>
          <button aria-label="关闭预览" onClick={() => report.current?.close()}>
            <X />
          </button>
        </div>
        <div>{preview}</div>
      </dialog>
    </div>
  );
}
