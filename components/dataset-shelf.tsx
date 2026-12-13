"use client";
import { useEffect, useState } from "react";
import { readSales, type Row } from "@/lib/sales";
type FileItem = { id: number; name: string; csv: string };
function request(
  action: "list" | "save" | "delete",
  payload?: { name: string; csv: string } | number,
) {
  return new Promise<FileItem[]>((resolve, reject) => {
    const open = indexedDB.open("sales-local", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("sheets", {
        keyPath: "id",
        autoIncrement: true,
      });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(
            "sheets",
            action === "list" ? "readonly" : "readwrite",
          ),
          store = tx.objectStore("sheets");
        if (action === "save") store.add(payload);
        if (action === "delete") store.delete(payload as number);
        const records = store.getAll();
        tx.oncomplete = () => resolve(records.result.reverse());
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
const quote = (s: string) => '"' + s.replaceAll('"', '""') + '"';
function encode(rows: Row[]) {
  return [
    "订单号,明细号,支付日期,商品,品类,数量,实付金额,退款金额",
    ...rows.map((x) =>
      [
        quote(x.id),
        quote(x.line),
        x.date,
        quote(x.name),
        quote(x.category),
        x.qty,
        (x.paid / 100).toFixed(2),
        (x.refund / 100).toFixed(2),
      ].join(","),
    ),
  ].join("\n");
}
export function DatasetShelf({
  file,
  rows,
  load,
}: {
  file: string;
  rows: Row[];
  load: (rows: Row[], file: string) => void;
}) {
  const [items, setItems] = useState<FileItem[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function update(action: "list" | "save" | "delete", id?: number) {
    setBusy(true);
    setError("");
    try {
      setItems(
        await request(
          action,
          action === "save" ? { name: file, csv: encode(rows) } : id,
        ),
      );
    } catch {
      setError("浏览器存储不可用，或空间不足。");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void update("list");
  }, []);
  return (
    <div className="shelf">
      <div className="panelhead">
        <b>浏览器数据集</b>
        {!!file && (
          <button
            className="link"
            disabled={busy || items.length >= 10}
            onClick={() => update("save")}
          >
            保存当前数据集
          </button>
        )}
      </div>
      <small>
        选择保存后，订单明细会保留在此浏览器，最多 10 份。请勿在共享电脑上保存。
      </small>
      {items.map((x) => (
        <div className="record" key={x.id}>
          <button
            onClick={() => {
              try {
                load(readSales(x.csv), x.name);
              } catch {
                setError("数据集读取失败，请重新导入。");
              }
            }}
          >
            {x.name} · #{x.id}
          </button>
          <button
            className="link"
            disabled={busy}
            onClick={() => {
              if (confirm("从此浏览器移除数据集？"))
                void update("delete", x.id);
            }}
          >
            移除
          </button>
        </div>
      ))}
      {error && <p>{error}</p>}
    </div>
  );
}
