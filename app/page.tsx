"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Truck,
  Gauge,
  LayoutDashboard,
  ChartNoAxesColumnIncreasing,
  Package,
  ReceiptText,
  Sparkles,
  Upload,
  CalendarDays,
  Database,
  ChartColumnBig,
  BookOpen,
  Download,
  FileSpreadsheet,
  X,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  Menu,
  Search,
} from "lucide-react";
import { SectionCards, Products } from "@/components/overview";
import {
  analyze,
  readSales,
  demoSales,
  sample,
  money,
  type Report,
} from "@/lib/sales";
import { Assistant, Quick, useConversation } from "@/components/assistant";

import { QueryDesk } from "@/components/query-desk";
import { diagnose } from "@/lib/diagnosis";
import { DiagnosisPage, Pulse } from "@/components/diagnosis";
import { DatasetShelf } from "@/components/dataset-shelf";
import { Trend, type Metric } from "@/components/trend";
import { Mix } from "@/components/mix";
import type { Run } from "@/lib/monitor";
import dynamic from "next/dynamic";
const Fulfillment = dynamic(() =>
  import("@/components/fulfillment").then((m) => m.Fulfillment),
);
const Monitor = dynamic(() =>
  import("@/components/monitor").then((m) => m.Monitor),
);
const pages = [
  "经营总览",
  "商品排行",
  "订单明细",
  "经营助手",
  "智能查数",
  "经营诊断",
  "履约分析",
  "模型监控",
];
const routes = [
  "overview",
  "products",
  "orders",
  "assistant",
  "query",
  "diagnosis",
  "fulfillment",
  "monitor",
];
const icons = [
  LayoutDashboard,
  Package,
  ReceiptText,
  Sparkles,
  ChartColumnBig,
  Activity,
  Truck,
  Gauge,
];
function Details({
  r,
  product,
  category,
  clear,
}: {
  r: Report;
  product: boolean;
  category?: string | null;
  clear?: () => void;
}) {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const list = product
    ? r.items.filter(
        (x) =>
          (!category || category === x.category) &&
          (x.name + x.category).includes(search),
      )
    : r.selected.filter((x) => (x.id + x.name + x.category).includes(search));
  const pages = Math.max(1, Math.ceil(list.length / 12)),
    part = list.slice(page * 12, page * 12 + 12);
  return (
    <>
      <div className="tools">
        <label className="search">
          <Search size={16} />
          <input
            placeholder={product ? "搜索商品或品类" : "搜索订单号、商品或品类"}
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
          />
        </label>
        <small>共 {list.length} 条</small>
      </div>
      {product ? (
        <Products
          items={part as Report["items"]}
          category={category}
          clear={() => {
            setPage(0);
            clear?.();
          }}
        />
      ) : (
        <div className="panel scroll">
          <table>
            <thead>
              <tr>
                {[
                  "订单号",
                  "明细号",
                  "支付日期",
                  "商品",
                  "件数",
                  "实付",
                  "退款",
                  "净销售额",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(part as Report["selected"]).map((x, i) => (
                <tr key={i}>
                  {[
                    x.id,
                    x.line,
                    x.date,
                    x.name,
                    x.qty,
                    money(x.paid),
                    money(x.refund),
                    money(x.paid - x.refund),
                  ].map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pager">
        <button
          aria-label="上一页"
          disabled={!page}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={17} />
        </button>
        {page + 1} / {pages}
        <button
          aria-label="下一页"
          disabled={page + 1 >= pages}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </>
  );
}

export default function Page() {
  const [data, setData] = useState(() => ({ rows: demoSales(), file: "" })),
    [days, setDays] = useState(30);
  const [page, setPage] = useState(0),
    [drawer, setDrawer] = useState(false),
    [enabled, setEnabled] = useState(false);
  const [help, setHelp] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const [metric, setMetric] = useState<Metric>("net");
  const [category, setCategory] = useState<string | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const refresh = () =>
      fetch("/api/ask", { cache: "no-store" })
        .then((x) => x.json())
        .then((x) => setEnabled(!!x.enabled))
        .catch(() => {});
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const r = useMemo(() => analyze(data.rows, days), [data, days]);
  const diagnosis = useMemo(() => diagnose(r), [r]);
  const [runs, setRuns] = useState<Run[]>([]);
  const record = (run: Run) => setRuns((prev) => [run, ...prev].slice(0, 100));
  const chat = useConversation(r, record);
  const separate = page >= 6;
  const [version, setVersion] = useState(0);
  useEffect(() => {
    function syncRoute() {
      const id = routes.indexOf(window.location.hash.slice(1));
      setPage(id < 0 ? 0 : id);
      setDrawer(false);
      modal.current?.close();
      window.scrollTo({ top: 0 });
    }
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);
  function go(n: number) {
    if (location.hash !== "#" + routes[n])
      window.history.pushState(null, "", "#" + routes[n]);
    setPage(n);
    setDrawer(false);
    window.scrollTo({ top: 0 });
  }
  function show(info = false) {
    setDrawer(false);
    setHelp(info);
    setError("");
    modal.current?.showModal();
  }
  function load(rows: Report["selected"], file = "") {
    chat.clear();
    setCategory(null);
    setMetric("net");
    setData({ rows, file });
    setVersion((v) => v + 1);
    setDays(file ? 0 : 30);
    go(0);
    modal.current?.close();
  }
  async function upload(file: File) {
    setLoading(true);
    try {
      if (file.size > 2 * 1024 * 1024) throw Error("文件不能超过 2 MB。");
      const text = await file.text();
      if (text.includes("�")) throw Error("无法读取文本，请另存为 UTF-8 CSV。");
      load(readSales(text), file.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法导入文件。");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="shell">
      {drawer && (
        <button
          aria-label="关闭导航"
          className="shade"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside className={drawer ? "shown" : ""}>
        <div className="brand">
          <span>
            <ChartNoAxesColumnIncreasing strokeWidth={3} size={23} />
          </span>
          电商运营分析
        </div>
        <small className="group">工作空间</small>
        <nav>
          {pages.map((x, i) => {
            const Icon = icons[i];
            return (
              <button
                key={i}
                aria-current={page === i ? "page" : undefined}
                className={page === i ? "active" : ""}
                onClick={() => go(i)}
              >
                <Icon size={18} />
                {x}
                {i === 3 && <em>AI</em>}
              </button>
            );
          })}
        </nav>
        <small className="group">数据管理</small>
        <nav>
          <button onClick={() => show()}>
            <Upload size={18} />
            导入订单
          </button>
          <button onClick={() => show(true)}>
            <BookOpen size={18} />
            指标口径
          </button>
        </nav>
        {!separate && (
          <div className="source">
            <div>
              <Database size={16} />
              当前数据源
            </div>
            <b title={data.file}>{data.file || "示例店铺"}</b>
            <small>
              {data.rows.length.toLocaleString("zh-CN")} 条明细 · 仅本地
            </small>
            <button
              className="link"
              onClick={() => (data.file ? load(demoSales()) : show())}
            >
              {data.file ? (
                <>
                  <RotateCcw size={13} />
                  恢复示例数据
                </>
              ) : (
                <>
                  切换数据 <ChevronRight size={14} />
                </>
              )}
            </button>
          </div>
        )}
      </aside>
      <main>
        <header>
          <div>
            <div className="title">
              <button
                className="hamb"
                aria-label="展开导航"
                onClick={() => setDrawer(true)}
              >
                <Menu />
              </button>
              <h1>{pages[page]}</h1>
              <span className="tag">
                {page === 6
                  ? "Olist 公开数据"
                  : page === 7
                    ? "当前会话"
                    : data.file
                      ? "已导入"
                      : "示例数据"}
              </span>
            </div>
            <div className="subtitle">
              {page === 6 ? (
                "巴西电商 · 购买月份 · 金额单位 BRL"
              ) : page === 7 ? (
                "本页自打开以来的模型请求与计划复用记录"
              ) : (
                <>
                  <CalendarDays size={14} />
                  {r.start} 至 {r.end}
                </>
              )}
            </div>
          </div>
          {!separate && (
            <div className="actions">
              <div className="switch">
                {[7, 14, 30, 0].map((d) => (
                  <button
                    key={d}
                    onClick={() => {
                      if (d !== days) {
                        chat.clear();
                        setCategory(null);
                        setDays(d);
                      }
                    }}
                    aria-pressed={d === days}
                    className={d === days ? "chosen" : ""}
                  >
                    {d ? d + " 天" : "全部"}
                  </button>
                ))}
              </div>
              <button className="primary" onClick={() => show()}>
                <Upload size={16} />
                导入数据
              </button>
            </div>
          )}
        </header>
        <div className="content" key={version + "-" + page + "-" + days}>
          {page === 0 && (
            <>
              <SectionCards r={r} metric={metric} choose={setMetric} />
              <Pulse d={diagnosis} r={r} open={() => go(5)} />
              <div className="pair">
                <Trend r={r} metric={metric} />
                <Mix r={r} selected={category} select={setCategory} />
              </div>
              <div className="pair below">
                <Products
                  items={r.items
                    .filter((x) => !category || x.category === category)
                    .slice(0, 5)}
                  open={() => go(1)}
                  category={category}
                  clear={() => setCategory(null)}
                />
                <Quick
                  r={r}
                  open={(question) => {
                    go(3);
                    if (question) void chat.ask(question);
                  }}
                />
              </div>
            </>
          )}
          {(page === 1 || page === 2) && (
            <Details
              r={r}
              product={page === 1}
              category={category}
              clear={() => setCategory(null)}
            />
          )}
          {page === 5 && (
            <DiagnosisPage
              d={diagnosis}
              r={r}
              chat={chat}
              enabled={enabled}
              source={data.file}
              rows={data.rows}
              renderRows={(selected) => (
                <Details product={false} r={{ ...r, selected }} />
              )}
            />
          )}
          {page === 4 && <QueryDesk r={r} enabled={enabled} record={record} />}
          {page === 6 && <Fulfillment />}
          {page === 7 && <Monitor runs={runs} clear={() => setRuns([])} />}
          {page === 3 && (
            <>
              <SectionCards r={r} />
              <Assistant
                r={r}
                chat={chat}
                enabled={enabled}
                openQuery={() => go(4)}
              />
            </>
          )}
        </div>
        {!separate && (
          <footer>
            按支付日期统计 · {r.selected.length.toLocaleString("zh-CN")} 条明细
            {r.prior ? " · 上期 " + r.prevStart + " 至 " + r.prevEnd : ""}
            <button className="link" onClick={() => show(true)}>
              查看指标口径
            </button>
          </footer>
        )}
      </main>
      <dialog ref={modal} aria-label={help ? "指标口径" : "导入订单"}>
        <div className="panelhead">
          <h2>{help ? "指标口径" : "导入订单"}</h2>
          <button aria-label="关闭" onClick={() => modal.current?.close()}>
            <X size={20} />
          </button>
        </div>
        {help ? (
          <div className="copy">
            <p>
              <b>净销售额</b>　明细实付金额合计减成功退款金额合计。
            </p>
            <p>
              <b>支付订单量</b>　按订单号去重，含已全额退款的支付订单。
            </p>
            <p>
              <b>净客单价</b>　净销售额除以支付订单量，四舍五入至分。
            </p>
            <p>
              <b>退款订单率</b>
              　有退款的订单数除以支付订单量，部分退款也计入。商品按品类和名称合并；单品退款率仅计算该商品发生退款的订单。pp
              表示百分点。
            </p>
            <p>
              以文件的最后支付日为截止日，缺失日期按无订单处理。上期为紧邻的等长区间，数据覆盖不足或增长率基数为零时不展示变化率。退款归到原支付日。
            </p>
          </div>
        ) : (
          <div className="copy">
            <p>
              仅导入已支付的订单明细，每条商品明细占一行。金额填写该行小计，单位为元。订单号和明细号组合必须唯一。
            </p>
            <label className="upload">
              <FileSpreadsheet size={29} />
              <strong>{loading ? "正在校验…" : "选择 CSV 文件"}</strong>
              <small>UTF-8 · 最大 2 MB · 10,000 条明细以内</small>
              <input
                type="file"
                accept=".csv"
                disabled={loading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void upload(f);
                }}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error} 原有数据未改变。
              </p>
            )}
            <div className="notice">
              <a
                className="link"
                download="订单模板.csv"
                href={
                  "data:text/csv;charset=utf-8," +
                  encodeURIComponent("\uFEFF" + sample)
                }
              >
                <Download size={15} />
                下载模板
              </a>
              <button
                className="link"
                disabled={loading}
                onClick={() => load(demoSales())}
              >
                <RotateCcw size={14} />
                加载示例数据
              </button>
            </div>
            <small>
              默认刷新后恢复示例。配置模型后，会发送问题、近期对话和汇总指标，订单明细留在浏览器。
            </small>
            <DatasetShelf rows={data.rows} file={data.file} load={load} />
          </div>
        )}
      </dialog>
    </div>
  );
}
