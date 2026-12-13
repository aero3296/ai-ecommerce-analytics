const { chromium } = require("playwright-core"),
  path = require("node:path"),
  http = require("http"),
  assert = require("node:assert/strict");
const next = require(path.resolve("node_modules/next"));
const fs = require("node:fs");
const root = process.env.TEMP || require("node:os").tmpdir();
const chrome =
  process.env.CHROME_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((f) => fs.existsSync(f));
if (!chrome) throw Error("Set CHROME_PATH to a Chromium executable");
process.env.NODE_ENV = "production";
const run = async () => {
  let badPlan = true;
  let sent,
    fail = false;
  const mock = http.createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    sent = JSON.parse(body);
    if (fail) {
      res.writeHead(500);
      res.end();
      return;
    }
    if (sent.stream) {
      res.setHeader("Content-Type", "text/event-stream");
      const emit = (content, finish_reason = null) =>
        res.write(
          "data: " +
            JSON.stringify({
              id: "s",
              created: 1,
              model: "local",
              object: "chat.completion.chunk",
              choices: [{ index: 0, finish_reason, delta: { content } }],
            }) +
            "\n\n",
        );
      emit("建议复核售后记录。");
      await new Promise((resolve) => setTimeout(resolve, 60));
      emit("检查异常渠道。");
      emit("随意虚构 88888 元。");
      emit("", "stop");
      res.end("data: [DONE]\n\n");
      return;
    }
    const planning = sent.tools.some((t) => t.function.name === "plan");
    const params = {
      group: "total",
      metric: "net",
      sort: "desc",
      limit: 1,
      minOrders: 0,
      operator: "none",
      threshold: 0,
      start: "2026-11-01",
      end: "2026-11-02",
    };
    if (planning && JSON.stringify(sent.messages).includes("33.33%")) {
      Object.assign(params, {
        metric: "rate",
        operator: "gt",
        threshold: 33.33,
      });
    }
    if (planning && badPlan) {
      params.limit = 100;
      badPlan = false;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        id: "local123",
        created: 1234567890,
        object: "chat.completion",
        model: "local",
        choices: [
          {
            index: 0,
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "t1",
                  type: "function",
                  function: {
                    name: planning
                      ? "plan"
                      : sent.tool_choice?.function?.name || "refunds",
                    arguments: planning ? JSON.stringify(params) : "{}",
                  },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      }),
    );
  });
  const serve = (sv) =>
    new Promise((resolve) =>
      sv.listen(0, "127.0.0.1", () =>
        resolve("http://127.0.0.1:" + sv.address().port),
      ),
    );
  process.env.AI_BASE_URL = (await serve(mock)) + "/v1";
  process.env.AI_API_KEY = "";
  process.env.AI_MODEL = "local";
  const app = next({ dev: false, dir: process.cwd() });
  await app.prepare();
  const host = await serve(http.createServer(app.getRequestHandler()));
  let browser;
  try {
    const { snapshot } = await import("../lib/insights.ts");
    const { analyze, demoSales } = await import("../lib/sales.ts");
    const body = {
      question: "退款",
      history: [],
      data: snapshot(analyze(demoSales(), 14)).data,
    };
    const ask = async () => {
      const response = await fetch(host + "/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 200);
      assert.ok(
        response.headers.get("content-type").includes("text/event-stream"),
      );
      return (await response.text())
        .trim()
        .split("\n\n")
        .map((row) => JSON.parse(row.slice(6)));
    };
    assert.equal(
      (await ask()).find((e) => e.type === "result").mode,
      "offline",
    );
    process.env.AI_API_KEY = "local-stub";
    const result = await ask();
    assert.equal(result.find((e) => e.type === "result").mode, "model");
    assert.equal(result.find((e) => e.type === "fact").tool, "refunds");
    assert.deepEqual(
      result.filter((e) => e.type === "delta").map((e) => e.text),
      ["建议复核售后记录。", "检查异常渠道。"],
    );
    const usage = result.filter((e) => e.type === "usage").at(-1);
    assert.equal(usage.calls, 2);
    assert(usage.reported >= 1 && usage.reported <= 2);
    assert.equal(result.at(-1).type, "done");
    fail = true;
    assert.equal(
      (await ask()).find((e) => e.type === "result").mode,
      "fallback",
    );
    fail = false;
    process.env.AI_API_KEY = "";
    console.log("HTTP/SSE mock OK");
    browser = await chromium.launch({
      headless: true,
      executablePath: chrome,
      args: [
        "--no-first-run",
        "--disable-breakpad",
        "--disable-crash-reporter",
        "--disable-gpu",
        "--disable-background-networking",
      ],
    });
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1060 },
    });
    p.setDefaultTimeout(5500);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message.slice(0, 210));
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 200));
    });
    await p.goto(host, { waitUntil: "networkidle" });
    const click = (text) => p.getByText(text, { exact: true }).first().click();
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({ path: path.join(root, "wide.png"), fullPage: true });
    const kpi = () =>
      p.locator(".kpi [data-slot=card-title]").allTextContents();
    assert.deepEqual(await kpi(), ["¥290,462", "1,427", "¥203.55", "3.36%"]);
    for (const metric of ["退款订单率", "净客单价", "支付订单量", "净销售额"]) {
      await p.getByLabel("查看" + metric + "趋势").click();
      assert.equal(
        await p.locator(".trend-head h2").innerText(),
        metric + "趋势",
      );
    }
    await click("上期对比");
    assert.equal(
      await p.locator(".trend-toggle").getAttribute("aria-pressed"),
      "false",
    );
    await click("上期对比");
    await p.locator(".share-btn").first().click();
    assert.equal(await p.locator(".products tbody tr").count(), 2);
    await click("查看全部");
    assert.equal(await p.locator(".products tbody tr").count(), 2);
    assert(p.url().endsWith("#products"));
    await p.getByLabel("清除品类筛选").click();
    assert.equal(await p.locator(".products tbody tr").count(), 10);
    await p.goBack();
    await p.locator(".trend-toggle").waitFor();
    await p.setViewportSize({ width: 375, height: 812 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "mobile-v08.png"),
        fullPage: true,
      });
    await p.setViewportSize({ width: 1440, height: 1060 });
    await click("14 天");
    assert((await p.locator(".pulse").innerText()).includes("5.62%"));
    await p.locator(".pulse").click();
    await p.locator(".diag-alerts article").first().waitFor();
    assert.equal(await p.locator(".diag-alerts article").count(), 2);
    assert((await p.locator(".bridges").innerText()).includes("5,763"));
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "diagnosis.png"),
        fullPage: true,
      });
    await p.locator(".impact").first().click();
    assert(
      (await p.locator(".evidence tbody").innerText()).includes("舒缓精华乳"),
    );
    assert(
      await p
        .locator(".evidence .scroll")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.locator(".evidence .switch button").last().click();
    assert(
      (await p.locator(".evidence tbody").innerText()).includes("舒缓精华乳"),
    );
    await p.keyboard.press("Escape");
    await click("查看退款明细");
    assert(
      (await p.locator(".evidence .diag-actions").innerText()).includes(
        "28 笔",
      ),
    );
    await p.keyboard.press("Escape");
    await click("预览与导出");
    assert((await p.locator(".printout").innerText()).includes("7,934"));
    await p.emulateMedia({ media: "print" });
    assert(await p.locator(".printout").isVisible());
    if (process.env.SAVE_PREVIEW === "1")
      await p.pdf({
        path: path.join(root, "report.pdf"),
        format: "A4",
        margin: { top: "15mm", left: "15mm", right: "15mm", bottom: "15mm" },
      });
    await p.emulateMedia({ media: "screen" });
    await p.keyboard.press("Escape");
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "diagnosis-mobile.png"),
        fullPage: true,
      });
    await p.setViewportSize({ width: 1440, height: 1060 });
    await click("30 天");
    const waitResult = async () => {
      await p
        .locator(".desk .verified,.desk [role=alert]")
        .first()
        .waitFor({ timeout: 27000 });
      if (await p.locator(".desk [role=alert]").count())
        throw Error(await p.locator(".desk [role=alert]").innerText());
    };
    await click("智能查数");
    await waitResult();
    assert((await p.locator(".bars").innerText()).includes("118,334"));
    await p.locator(".barrow").first().click();
    await p.getByLabel("对应订单明细").waitFor();
    assert.equal(await p.locator(".orderproof tbody tr").count(), 10);
    await p.locator(".orderproof input").check();
    assert((await p.locator(".orderproof tbody tr").count()) > 0);
    await p.locator(".orderproof .link").click();
    await click("SQL");
    assert(
      (await p.locator("pre").innerText()).includes("COUNT(DISTINCT order_id)"),
    );
    await click("明细");
    assert.equal(await p.locator(".output tbody tr").count(), 5);
    for (const i of [2, 3, 1]) {
      await p.locator(".askbox .suggest button").nth(i).click();
      await waitResult();
      assert.equal(await p.locator(".barrow").count(), i === 2 ? 7 : 5);
    }
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "query.png"),
        fullPage: true,
      });
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "query-mobile.png"),
        fullPage: true,
      });
    await p.setViewportSize({ width: 1440, height: 1060 });
    await click("经营总览");
    await click("7 天");
    assert.notEqual((await kpi())[0], "¥290,462");
    await click("30 天");
    await click("哪款商品卖得最好？");
    await p
      .locator(".turn")
      .last()
      .getByText("本地规则", { exact: true })
      .waitFor();
    assert((await p.locator(".insights").innerText()).includes("轻量机械键盘"));
    await click("经营总览");
    await click("查看全部");
    await p.locator(".search input").fill("键盘");
    assert.equal(await p.locator("tbody tr").count(), 1);
    await click("订单明细");
    await p.getByLabel("下一页").click();
    await p.locator("nav button").filter({ hasText: "经营助手" }).click();
    await click("14 天");
    const ready = () =>
      p
        .locator(".turn")
        .last()
        .getByText("本地规则", { exact: true })
        .waitFor();
    await p.locator(".starter").first().click();
    await ready();
    const getAnswer = () => p.locator(".turn").last().innerText();
    assert((await getAnswer()).includes("7,934"));
    assert((await getAnswer()).includes("舒缓精华乳"));
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "assistant.png"),
        fullPage: true,
      });
    await p.getByText("它的退款情况呢？", { exact: true }).first().click();
    await ready();
    const pathLog = p.locator(".turn").last().locator(".exec-path");
    await pathLog.locator("summary").click();
    assert((await pathLog.innerText()).includes("完成计算"));
    await p.locator(".turn").last().locator(".trace summary").click();
    assert((await getAnswer()).includes("¥555"));
    assert.equal(await p.locator(".turn").count(), 2);
    await p.locator("nav button").filter({ hasText: "经营总览" }).click();
    await p.locator("nav button").filter({ hasText: "经营助手" }).click();
    assert.equal(await p.locator(".turn").count(), 2);
    await click("30 天");
    await p.locator(".turn").first().waitFor({ state: "detached" });
    assert.equal(await p.locator(".turn").count(), 0);
    for (const q of [
      "退款情况如何？",
      "有多少笔订单？",
      "客单价是多少？",
      "哪款商品卖得最好？",
      "净销售额是多少？",
      "与上期相比如何？",
      "生成经营报告",
    ]) {
      await p.locator(".rail").getByText(q, { exact: true }).click();
      await ready();
    }
    assert((await getAnswer()).includes("经营报告"));
    await click("新对话");
    assert.equal(await p.locator(".turn").count(), 0);
    await click("导入数据");
    const send = async (data) =>
      p.locator("input[type=file]").setInputFiles({
        name: "sales.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(data),
      });
    await send("bad");
    await p.locator("[role=alert]").waitFor();
    assert.equal((await kpi())[0], "¥290,462");
    const csv = decodeURIComponent(
      (await p.locator("a[download]").getAttribute("href")).split(",")[1],
    );
    await send(csv);
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.deepEqual(await kpi(), ["¥399", "2", "¥199.5", "50.00%"]);
    await click("导入数据");
    await click("保存当前数据集");
    await p.locator(".shelf .record").waitFor();
    await p.locator(".shelf .record button").first().click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.deepEqual(await kpi(), ["¥399", "2", "¥199.5", "50.00%"]);
    process.env.AI_API_KEY = "local-stub";
    await click("智能查数");
    await waitResult();
    await p.locator(".askbox input").fill("本期净销售额是多少？");
    await click("查询");
    await waitResult();
    assert((await p.locator(".filters").innerText()).includes("修正一次"));
    assert(!JSON.stringify(sent).includes("蓝牙耳机"));
    const last = sent;
    await click("查询");
    await waitResult();
    assert((await p.locator(".filters").innerText()).includes("复用计划"));
    assert.equal(sent, last);
    await p.locator(".desk .exec-path summary").click();
    const steps = await p.locator(".desk .exec-path").innerText();
    assert(
      steps.includes("复用已校验的计划") &&
        steps.includes("核对通过") &&
        steps.includes("只读 SQL"),
    );
    await click("明细");
    assert((await p.locator(".output tbody").innerText()).includes("¥399"));
    assert((await p.locator(".output tbody").innerText()).includes("50.00%"));
    await click("经营总览");
    await click("导入数据");
    await send(csv.replace("A01,2,", "A03,2,"));
    await p.locator("dialog").waitFor({ state: "hidden" });
    await click("智能查数");
    await waitResult();
    await p.locator(".askbox input").fill("全店退款订单率高于 33.33% 才显示");
    await click("查询");
    await waitResult();
    assert((await p.locator(".bars").innerText()).includes("33.33%"));
    process.env.AI_API_KEY = "";
    await click("恢复示例数据");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(450);
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "small.png"),
        fullPage: true,
      });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.getByLabel("展开导航").click();
    await click("指标口径");
    await p.keyboard.press("Escape");
    await p.setViewportSize({ width: 1250, height: 800 });
    process.env.AI_API_KEY = "local-stub";
    await p.reload({ waitUntil: "networkidle" });
    {
      await p.locator("nav button").filter({ hasText: "经营助手" }).click();
      await p
        .locator(".rail")
        .getByText("退款情况如何？", { exact: true })
        .click();
    }
    await p
      .getByText(/AI 工具调用/)
      .first()
      .waitFor();
    await p.locator(".tip").last().waitFor();
    assert((await getAnswer()).includes("复核售后记录"));
    assert(!JSON.stringify(sent).includes("云感降噪耳机"));
    assert(!JSON.stringify(sent).includes("S2026"));
    await click("14 天");
    await p.locator(".starter").first().click();
    await p.locator(".tip").last().waitFor();
    await click("它的退款情况呢？");
    await p.locator(".turn").last().locator(".tip").waitFor();
    assert((await getAnswer()).includes("¥370"));
    assert(JSON.stringify(sent).includes("drivers"));
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(320);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "assistant-mobile.png"),
        fullPage: true,
      });
    await p.setViewportSize({ width: 1250, height: 900 });
    await p.locator("nav").getByText("经营诊断", { exact: true }).click();
    await click("生成 AI 建议");
    await p
      .locator(".diagnostics")
      .getByText(/复核售后记录/)
      .first()
      .waitFor();
    await p.locator(".diagnostics .primary").first().waitFor();
    await p.getByText("重新生成", { exact: true }).first().waitFor();
    await click("模型监控");
    await p.locator('[class^="mon-"]').first().waitFor();
    assert(!(await p.locator(".content").innerText()).includes("云感降噪耳机"));
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "monitor.png"),
        fullPage: true,
      });
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.locator(".mon-tab").filter({ hasText: "查询" }).click();
    assert.equal(await p.locator(".mon-row").count(), 0);
    await p.locator(".mon-tab").filter({ hasText: "问答" }).click();
    assert.equal(await p.locator(".mon-row").count(), 4);
    await click("清空记录");
    assert.equal(await p.locator(".mon-row").count(), 0);
    await p.setViewportSize({ width: 1440, height: 1050 });
    await click("履约分析");
    await p
      .getByText(/96,?469/)
      .first()
      .waitFor();
    assert((await p.locator(".content").innerText()).includes("6.77"));
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "fulfillment.png"),
        fullPage: true,
      });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(350);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SAVE_PREVIEW === "1")
      await p.screenshot({
        path: path.join(root, "fulfillment-mobile.png"),
        fullPage: true,
      });
    const locationFilter = p.getByLabel("收货州", { exact: false });
    await locationFilter.selectOption("SP");
    assert.equal(
      await p.locator(".ol-metrics strong").first().innerText(),
      "40,493",
    );
    await click("末 3 个月");
    assert.notEqual(
      await p.locator(".ol-metrics strong").first().innerText(),
      "40,493",
    );
    await p.locator(".ol-scroll button").first().click();
    assert.equal(
      await locationFilter.inputValue(),
      (await p.locator(".ol-scroll button").first().innerText()).trim(),
    );
    await p.goto(host + "/#monitor", { waitUntil: "networkidle" });
    await p.locator(".mon-page").waitFor();
    await p.reload({ waitUntil: "networkidle" });
    await p.locator(".mon-page").waitFor();
    assert.equal(errors.length, 0);
    console.log("BROWSER CHECKS PASSED");
  } finally {
    await browser?.close();
  }
};
run()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message.slice(0, 550), e.stack?.slice(-340));
    process.exit(1);
  });
