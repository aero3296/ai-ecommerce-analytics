import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, realpathSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { GET, POST, DELETE } from "../app/api/reports/route.ts";
test("本机报告库可跨连接读写、拒绝跨站请求及多余字段、支持精确删除", async () => {
  const cwd = process.cwd(),
    root = mkdtempSync(join(realpathSync.native(tmpdir()), "report-test-"));
  const url = "http://127.0.0.1:3000";
  function req(method: string, body?: unknown, origin = url) {
    return new Request(url + "/api/reports", {
      method,
      headers: {
        host: "127.0.0.1:3000",
        origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  }
  const valid = {
    title: "月报",
    text: "复核金额",
    start: "2026-11-01",
    end: "2026-11-30",
  };
  try {
    process.chdir(root);
    assert.equal(
      (await GET(req("GET", undefined, "https://example.invalid"))).status,
      403,
    );
    assert.equal(
      (await POST(req("POST", { ...valid, orders: ["test"] }))).status,
      400,
    );
    assert.equal(
      (await POST(req("POST", { ...valid, end: "2026-11-31" }))).status,
      400,
    );
    assert(!existsSync(".local-data"));
    const res = await POST(req("POST", valid));
    assert.equal(res.status, 201);
    const { id } = await res.json();
    const list = async () => (await (await GET(req("GET"))).json()).reports;
    assert.equal((await list())[0].text, valid.text);
    assert.equal((await DELETE(req("DELETE", { id }))).status, 200);
    assert.equal((await list()).length, 0);
  } finally {
    process.chdir(cwd);
    if (realpathSync.native(root) === root)
      rmSync(root, { recursive: true, force: true });
  }
});
