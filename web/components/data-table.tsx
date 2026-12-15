"use client";
/**
 * Interactive table (components/data_tables.py): sortable columns, optional search, CSV export of
 * exactly the rows shown, progress-bar columns for ratios, check marks for flags, and optional row
 * selection stored in the URL. Values arrive raw (numbers, epoch ms, booleans) and are formatted here
 * the same way as the original column formats.
 */
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Download, Search } from "lucide-react";
import { comma, fixed, fmtDt, fmtPct } from "@/lib/core/format";
import { tsText } from "@/lib/core/time";
import { Toggle } from "./controls";
import { useUrlUpdate } from "./url-state";

export type Cell = string | number | boolean | null;
export type Kind = "text" | "int" | "num" | "hours" | "pct" | "pctbar" | "dt" | "date" | "bool" | "id";
export interface Column { key: string; label: string; kind?: Kind; wrap?: boolean; help?: string; decimals?: number }

interface Props {
  columns: Column[]; rows: Record<string, Cell>[]; height?: number; search?: boolean; exportName?: string;
  select?: { param: string; key: string; value: string | null };
  toggle?: { label: string; key: string };
  caption?: string;
}

function display(v: Cell, c: Column) {
  if (v === null || v === undefined || (typeof v === "number" && Number.isNaN(v))) return c.kind === "bool" ? null : "–";
  switch (c.kind) {
    case "int": return comma(v as number);
    case "id": return String(v);
    case "num": return fixed(v as number, c.decimals ?? 1);
    case "hours": return fixed(v as number, c.decimals ?? 1);
    case "pct": return fmtPct(v as number, c.decimals ?? 1);
    case "dt": return fmtDt(v as number);
    case "date": return fmtDt(v as number, false);
    default: return String(v);
  }
}

function csvValue(v: Cell, c: Column): string {
  if (v === null || v === undefined || (typeof v === "number" && Number.isNaN(v))) return "";
  let s: string;
  if (c.kind === "dt" || c.kind === "date") s = tsText(v as number);
  else if (typeof v === "boolean") s = v ? "True" : "False";
  else s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function slug(t: string) { return t.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); }

export function DataTable({ columns, rows, height, search = false, exportName, select, toggle, caption }: Props) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState(false);
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const update = useUrlUpdate();

  const shown = useMemo(() => {
    let r = rows;
    if (toggle && only) r = r.filter((x) => x[toggle.key] === true);
    const t = q.trim().toLowerCase();
    if (t) r = r.filter((x) => columns.some((c) => String(display(x[c.key], c) ?? "").toLowerCase().includes(t)
                                             || String(x[c.key] ?? "").toLowerCase().includes(t)));
    if (sort) {
      r = r.map((x, i) => [x, i] as const).sort((a, b) => {
        const x = a[0][sort.key], y = b[0][sort.key];
        const xn = x === null || (typeof x === "number" && Number.isNaN(x));
        const yn = y === null || (typeof y === "number" && Number.isNaN(y));
        if (xn || yn) return xn && yn ? a[1] - b[1] : xn ? 1 : -1;
        const cmp = (x as number | string) < (y as number | string) ? -1 : (x as number | string) > (y as number | string) ? 1 : 0;
        return (sort.desc ? -cmp : cmp) || a[1] - b[1];
      }).map((p) => p[0]);
    }
    return r;
  }, [rows, q, sort, columns, toggle, only]);

  const exportCsv = () => {
    const lines = [columns.map((c) => c.key).join(","), ...shown.map((r) => columns.map((c) => csvValue(r[c.key], c)).join(","))];
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slug(exportName ?? "table")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div>
      {toggle && <div style={{ marginBottom: 10 }}><Toggle checked={only} onChange={setOnly} label={toggle.label} /></div>}
      {search && (
        <div style={{ position: "relative", marginBottom: 8 }}>
          <Search size={15} aria-hidden style={{ position: "absolute", left: 10, top: 11, color: "var(--cb-text-3)" }} />
          <input className="cb-input" style={{ paddingLeft: 32 }} placeholder="Type to filter rows…" value={q}
                 onChange={(e) => setQ(e.target.value)} aria-label="Search table" />
        </div>
      )}
      <div className="cb-table-wrap" style={{ maxHeight: height }}>
        <table className="cb-table">
          <thead>
            <tr>
              {columns.map((c) => {
                const num = c.kind && !["text", "dt", "date", "bool", "pctbar"].includes(c.kind);
                const s = sort?.key === c.key ? sort : null;
                const Icon = s ? (s.desc ? ArrowDown : ArrowUp) : ArrowUpDown;
                return (
                  <th key={c.key} className={num ? "num" : undefined} title={c.help}
                      aria-sort={s ? (s.desc ? "descending" : "ascending") : "none"}>
                    <button type="button" onClick={() => setSort(s ? (s.desc ? null : { key: c.key, desc: true }) : { key: c.key, desc: false })}>
                      {c.label} <Icon aria-hidden />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const sel = select ? String(r[select.key]) === select.value : false;
              return (
                <tr key={select ? String(r[select.key]) : i} data-selectable={select ? "" : undefined} aria-selected={select ? sel : undefined}
                    tabIndex={select ? 0 : undefined}
                    onClick={select ? () => update((p) => p.set(select.param, String(r[select.key]))) : undefined}
                    onKeyDown={select ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); update((p) => p.set(select.param, String(r[select.key]))); } } : undefined}>
                  {columns.map((c) => {
                    const v = r[c.key];
                    if (c.kind === "bool") {
                      return <td key={c.key}><span className="cb-tick" data-on={v === true} aria-label={v ? "Yes" : "No"}>{v === true && <Check aria-hidden />}</span></td>;
                    }
                    if (c.kind === "pctbar") {
                      const f = typeof v === "number" && Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) * 100 : 0;
                      return (
                        <td key={c.key}><div className="cb-cell-bar">
                          <div className="cb-meter"><span className="cb-meter-fill" style={{ width: `${f}%`, background: "var(--cb-highlight)" }} /></div>
                          <span>{display(v, { ...c, kind: "pct" })}</span>
                        </div></td>
                      );
                    }
                    const num = c.kind && !["text", "dt", "date"].includes(c.kind);
                    return <td key={c.key} className={c.wrap ? "wrap" : num ? "num" : undefined}>{display(v, c)}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(exportName || caption) && (
        <div className="cb-table-foot">
          <span>{caption ?? `${comma(shown.length)} rows`}</span>
          {exportName && <button type="button" className="cb-btn cb-btn-sm" onClick={exportCsv}><Download aria-hidden /> Export CSV</button>}
        </div>
      )}
    </div>
  );
}
