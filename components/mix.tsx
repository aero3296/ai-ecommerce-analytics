"use client";

import { useState } from "react";
import { type Report, money } from "@/lib/sales";

const COLORS = [
  "#7055e9",
  "#14b8a6",
  "#f39c58",
  "#3b82f6",
  "#e85d88",
  "#94a3b8",
] as const;
const R = 48;
const C = 2 * Math.PI * R;

type Slice = {
  key: string;
  name: string;
  label: string;
  net: number;
  color: string;
  other: boolean;
};

const fmtPct = (net: number, total: number) =>
  total > 0 ? `${((Math.max(0, net) / total) * 100).toFixed(1)}%` : "—";

export function Mix({
  r,
  selected,
  select,
}: {
  r: Report;
  selected: string | null;
  select: (name: string | null) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const total = r.now.net > 0 ? r.now.net : 0;
  const cats = r.cats;
  const slices: Slice[] =
    cats.length <= 6
      ? cats.map((c, i) => ({
          key: `c-${i}`,
          name: c.name,
          label: c.name,
          net: c.net,
          color: COLORS[i] ?? COLORS[5],
          other: false,
        }))
      : [
          ...cats.slice(0, 5).map((c, i) => ({
            key: `c-${i}`,
            name: c.name,
            label: c.name,
            net: c.net,
            color: COLORS[i] ?? COLORS[5],
            other: false,
          })),
          {
            key: "__other__",
            name: "",
            label: `其他(${cats.length - 5}类)`,
            net: cats.slice(5).reduce((s, c) => s + c.net, 0),
            color: COLORS[5],
            other: true,
          },
        ];

  const arcBase = Math.max(
    total,
    slices.reduce((s, x) => s + Math.max(0, x.net), 0),
  );
  const selSlice =
    selected === null
      ? null
      : (slices.find((s) => !s.other && s.name === selected) ?? null);
  const selCat =
    selected === null ? null : (cats.find((c) => c.name === selected) ?? null);
  const hovSlice =
    hover === null ? null : (slices.find((s) => s.key === hover) ?? null);
  const active =
    hovSlice ??
    selSlice ??
    (selCat ? { key: "__ext__", net: selCat.net } : null);
  const activeKey = active?.key ?? null;

  let offset = 0;
  const arcs = slices.map((s) => {
    const len = arcBase > 0 ? (Math.max(0, s.net) / arcBase) * C : 0;
    const start = offset;
    offset += len;
    return { s, len, start };
  });

  const leave = (key: string) => setHover((k) => (k === key ? null : k));

  return (
    <section className="panel share-panel">
      <div className="panelhead share-head">
        <h2>品类销售占比</h2>
        {selected ? (
          <button
            type="button"
            className="share-clear"
            onClick={() => select(null)}
            title={`清除「${selected}」筛选`}
          >
            清除筛选
          </button>
        ) : null}
      </div>
      <p
        className={`share-cue${selected ? " share-cue-on" : ""}`}
        title={selected ? `已筛选下方商品排行：${selected}` : undefined}
      >
        {selected ? `已筛选「${selected}」` : "点击品类可筛选下方商品排行"}
      </p>

      <div className="share-body">
        <div className="share-chart">
          <svg
            className="share-svg"
            viewBox="0 0 120 120"
            role="img"
            aria-label={`品类销售占比，共${cats.length}个品类`}
          >
            <circle className="share-track" cx="60" cy="60" r={R} />
            {arcs.map(({ s, len, start }) =>
              len > 0 ? (
                <circle
                  key={s.key}
                  cx="60"
                  cy="60"
                  r={R}
                  className={`share-arc${activeKey === s.key ? " share-arc-active" : activeKey ? " share-arc-dim" : ""}`}
                  style={{
                    stroke: s.color,
                    cursor: s.other ? "default" : "pointer",
                  }}
                  strokeDasharray={`${len === C ? C : Math.max(len * 0.8, len - 1.4)} ${C - (len === C ? C : Math.max(len * 0.8, len - 1.4))}`}
                  strokeDashoffset={-start}
                  onMouseEnter={() => setHover(s.key)}
                  onMouseLeave={() => leave(s.key)}
                  onClick={
                    s.other
                      ? undefined
                      : () => select(selected === s.name ? null : s.name)
                  }
                >
                  <title>{`${s.label} · ${fmtPct(s.net, total)} · ${money(s.net)}`}</title>
                </circle>
              ) : null,
            )}
          </svg>
          <div className="share-center" aria-live="polite">
            <strong className="share-val">
              {active ? fmtPct(active.net, total) : cats.length}
            </strong>
            <span
              className="share-amt"
              title={active ? money(active.net) : `${cats.length}个品类`}
            >
              {active ? money(active.net) : "个品类"}
            </span>
          </div>
        </div>

        <div
          className="share-legend"
          role="group"
          aria-label="品类图例，点击可筛选下方商品排行"
        >
          {slices.length === 0 ? (
            <p className="share-empty">暂无品类数据</p>
          ) : (
            slices.map((s) => {
              const p = fmtPct(s.net, total);
              const isSel = !s.other && selected === s.name;
              const cls = `share-row${s.other ? " share-other" : " share-btn"}${isSel ? " share-row-sel" : ""}${activeKey === s.key ? " share-row-active" : ""}`;
              const tip = s.other
                ? `${s.label}（汇总项不可筛选）· ${p} · ${money(s.net)}`
                : `${s.name} · ${p} · ${money(s.net)}`;
              const inner = (
                <>
                  <i style={{ background: s.color }} aria-hidden="true" />
                  <span className="share-name">{s.label}</span>
                  <span className="share-pct">{p}</span>
                </>
              );
              return s.other ? (
                <div
                  key={s.key}
                  className={cls}
                  title={tip}
                  onMouseEnter={() => setHover(s.key)}
                  onMouseLeave={() => leave(s.key)}
                >
                  {inner}
                </div>
              ) : (
                <button
                  key={s.key}
                  type="button"
                  className={cls}
                  aria-pressed={isSel}
                  title={tip}
                  onMouseEnter={() => setHover(s.key)}
                  onMouseLeave={() => leave(s.key)}
                  onFocus={() => setHover(s.key)}
                  onBlur={() => leave(s.key)}
                  onClick={() => select(isSel ? null : s.name)}
                >
                  {inner}
                </button>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
