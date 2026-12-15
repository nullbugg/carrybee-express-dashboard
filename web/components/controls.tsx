"use client";
/** Filter controls, selects, tabs and toggles. Values live in the URL (see url-state.tsx). */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, Check, ChevronDown, RotateCcw, X } from "lucide-react";
import { setList, useUrlUpdate } from "./url-state";

// ---------------------------------------------------------------- date range
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-03-02" -> "02 Mar 2026" (string parts only: no time zone can shift the day). */
function fmtDay(iso: string) {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d} ${MONTHS[Number(m) - 1]} ${y}` : "—";
}
/** Calendar days from a to b, both included (UTC dates, so DST cannot change the count). */
function spanDays(a: string, b: string) {
  const t = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return a && b ? Math.round((t(b) - t(a)) / 86_400_000) + 1 : null;
}

/** One end of a range: the formatted date over a native date input that is invisible but receives
 *  clicks, focus and keys, so the browser's own date picker and keyboard editing keep working. */
function DateEnd({ id, label, value, min, max, onChange }: {
  id: string; label: string; value: string; min: string; max: string; onChange: (v: string) => void;
}) {
  const open = (el: HTMLInputElement) => { try { el.showPicker(); } catch { /* not supported: native focus only */ } };
  return (
    <span className="cb-date-end">
      <span className="cb-date-text" aria-hidden>{fmtDay(value)}</span>
      <input id={id} className="cb-date-native" type="date" aria-label={label} min={min} max={max} value={value}
             onChange={(e) => onChange(e.target.value)} onClick={(e) => open(e.currentTarget)}
             onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e.currentTarget); } }} />
    </span>
  );
}

/** A from → to date field: calendar icon, both dates as "02 Mar 2026", and the days covered. */
export function DateRange({ label, ids, labels, min, max, from, to, onFrom, onTo, className }: {
  label: string; ids: [string, string]; labels: [string, string]; min: string; max: string; from: string; to: string;
  onFrom: (v: string) => void; onTo: (v: string) => void; className?: string;
}) {
  const gid = useId();
  const days = spanDays(from, to);
  return (
    <div className={`cb-daterange-wrap ${className ?? ""}`}>
      <span className="cb-label" id={gid}>{label}</span>
      <div className="cb-daterange" role="group" aria-labelledby={gid}>
        <CalendarDays className="cb-date-icon" size={16} aria-hidden />
        <DateEnd id={ids[0]} label={labels[0]} value={from} min={min} max={to || max} onChange={onFrom} />
        <ArrowRight className="cb-date-sep" size={14} aria-hidden />
        <DateEnd id={ids[1]} label={labels[1]} value={to} min={from || min} max={max} onChange={onTo} />
        {days !== null && days > 0 && <span className="cb-date-days" title={`${days} calendar days, both dates included`}>{days} d</span>}
      </div>
    </div>
  );
}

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
  const cols = ["minmax(300px,2.4fr)"];
  if (cities) cols.push("minmax(180px,1.6fr)");
  if (statuses) cols.push("minmax(170px,1.3fr)");
  cols.push("auto");
  return (
    <div className="cb-filterbar" style={{ display: "grid", gap: 10, alignItems: "end", gridTemplateColumns: cols.join(" ") }}>
      <DateRange label="Closure date" ids={["f-from", "f-to"]} min={lo} max={hi} from={from} to={to}
                 labels={["Closure date from (order_delivery_date)", "Closure date to (order_delivery_date)"]}
                 onFrom={(v) => setDate("from", v)} onTo={(v) => setDate("to", v)} />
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
