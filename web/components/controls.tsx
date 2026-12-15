"use client";
/** Filter controls, selects, tabs and toggles. Values live in the URL (see url-state.tsx). */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, RotateCcw, X } from "lucide-react";
import { setList, useUrlUpdate } from "./url-state";

// ---------------------------------------------------------------- popover select
interface SelectProps {
  label: string; options: { value: string; label: string }[]; value: string[]; placeholder: string;
  multiple?: boolean; onChange: (v: string[]) => void; searchable?: boolean;
}

export function Select({ label, options, value, placeholder, multiple = true, onChange, searchable }: SelectProps) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const search = searchable ?? options.length > 8;
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t)) : options;
  }, [options, q]);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const toggle = (v: string) => {
    if (!multiple) { onChange([v]); setOpen(false); return; }
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };
  const text = value.length === 0 ? null
    : multiple ? value.map((v) => options.find((o) => o.value === v)?.label ?? v).join(", ")
      : options.find((o) => o.value === value[0])?.label ?? value[0];
  return (
    <div ref={root} style={{ position: "relative" }}
         onKeyDown={(e) => {
           if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
           if (!open) return;
           if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)); }
           if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
           if (e.key === "Enter" && shown[active]) { e.preventDefault(); toggle(shown[active].value); }
         }}>
      <label className="cb-label" htmlFor={id}>{label}</label>
      <button id={id} type="button" className="cb-select-btn" aria-haspopup="listbox" aria-expanded={open}
              onClick={() => { setOpen((o) => !o); setQ(""); setActive(0); }}>
        <span className="cb-select-val">{text ?? <span className="cb-placeholder">{placeholder}</span>}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 2 }}>
          {multiple && value.length > 0 && (
            <span role="button" tabIndex={-1} aria-label={`Clear ${label}`} title="Clear"
                  onClick={(e) => { e.stopPropagation(); onChange([]); }} style={{ display: "inline-flex", color: "var(--cb-text-3)" }}>
              <X size={14} aria-hidden />
            </span>
          )}
          <ChevronDown size={15} aria-hidden style={{ color: "var(--cb-text-3)" }} />
        </span>
      </button>
      {open && (
        <div className="cb-pop" role="listbox" aria-multiselectable={multiple} aria-label={label}>
          {search && <input className="cb-input" autoFocus placeholder="Type to search…" value={q}
                            onChange={(e) => { setQ(e.target.value); setActive(0); }} aria-label={`Search ${label}`} />}
          {shown.length === 0 && <div className="cb-opt" aria-disabled>No match</div>}
          {shown.map((o, i) => {
            const on = value.includes(o.value);
            return (
              <button key={o.value} type="button" role="option" aria-selected={on} className="cb-opt"
                      data-active={i === active} onMouseEnter={() => setActive(i)} onClick={() => toggle(o.value)}>
                {multiple && <span className="cb-check">{on && <Check size={12} aria-hidden />}</span>}
                <span>{o.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- global filter bar
interface FilterBarProps {
  lo: string; hi: string; from: string; to: string;
  cities?: string[]; selectedCities?: string[]; statuses?: string[]; selectedStatuses?: string[];
}

/** Closure date (order_delivery_date) range, delivery city, final status and Reset. */
export function FilterBar({ lo, hi, from, to, cities, selectedCities = [], statuses, selectedStatuses = [] }: FilterBarProps) {
  const update = useUrlUpdate();
  const setDate = (key: "from" | "to", v: string) => update((p) => {
    if (!v || (key === "from" && v === lo) || (key === "to" && v === hi)) p.delete(key); else p.set(key, v);
  });
  const cols = ["minmax(150px,1.25fr)", "minmax(150px,1.25fr)"];
  if (cities) cols.push("minmax(180px,1.6fr)");
  if (statuses) cols.push("minmax(170px,1.3fr)");
  cols.push("auto");
  return (
    <div className="cb-filterbar" style={{ display: "grid", gap: 10, alignItems: "end", gridTemplateColumns: cols.join(" ") }}>
      <div>
        <label className="cb-label" htmlFor="f-from">Closure date from</label>
        <input id="f-from" className="cb-input" type="date" min={lo} max={hi} value={from}
               onChange={(e) => setDate("from", e.target.value)} />
      </div>
      <div>
        <label className="cb-label" htmlFor="f-to">to (order_delivery_date)</label>
        <input id="f-to" className="cb-input" type="date" min={lo} max={hi} value={to}
               onChange={(e) => setDate("to", e.target.value)} />
      </div>
      {cities && <Select label="Delivery city" placeholder="All cities" value={selectedCities}
                         options={cities.map((c) => ({ value: c, label: c }))}
                         onChange={(v) => update((p) => setList(p, "city", v))} />}
      {statuses && <Select label="Final status" placeholder="All statuses" value={selectedStatuses}
                           options={statuses.map((c) => ({ value: c, label: c }))}
                           onChange={(v) => update((p) => setList(p, "status", v))} />}
      <button type="button" className="cb-btn" title="Clear all filters"
              onClick={() => update((p) => { for (const k of ["from", "to", "city", "status"]) p.delete(k); })}>
        <RotateCcw aria-hidden /> Reset
      </button>
    </div>
  );
}

/** A single choice stored in one URL parameter (e.g. the City Performance drill-down city). */
export function ParamSelect({ label, param, options, value, placeholder = "Choose…" }:
  { label: string; param: string; options: { value: string; label: string }[]; value: string; placeholder?: string }) {
  const update = useUrlUpdate();
  return <Select label={label} options={options} value={value ? [value] : []} multiple={false} placeholder={placeholder}
                 onChange={(v) => update((p) => p.set(param, v[0]))} searchable={options.length > 8} />;
}

// ---------------------------------------------------------------- tabs
export function Tabs({ labels, children, initial = 0 }: { labels: string[]; children: ReactNode[]; initial?: number }) {
  const [i, setI] = useState(initial);
  const id = useId();
  return (
    <div>
      <div className="cb-tabs" role="tablist">
        {labels.map((l, k) => (
          <button key={l} id={`${id}-t${k}`} type="button" role="tab" className="cb-tab" aria-selected={i === k}
                  aria-controls={`${id}-p${k}`} tabIndex={i === k ? 0 : -1} onClick={() => setI(k)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") { e.preventDefault(); setI((i + 1) % labels.length); }
                    if (e.key === "ArrowLeft") { e.preventDefault(); setI((i - 1 + labels.length) % labels.length); }
                  }}>{l}</button>
        ))}
      </div>
      {children.map((c, k) => (
        <div key={k} id={`${id}-p${k}`} role="tabpanel" aria-labelledby={`${id}-t${k}`} hidden={i !== k}
             className={i === k ? "cb-tabpanel" : undefined}>
          {c}
        </div>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="cb-toggle" onClick={() => onChange(!checked)}>
      <span className="cb-toggle-track" aria-hidden /> {label}
    </button>
  );
}
