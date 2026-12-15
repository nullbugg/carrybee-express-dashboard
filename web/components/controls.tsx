"use client";
/** Filter controls, selects, tabs and toggles. Values live in the URL (see url-state.tsx). */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, RotateCcw, X } from "lucide-react";
import { setList, useUrlUpdate } from "./url-state";

// ---------------------------------------------------------------- date field (button + calendar popover)
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
  "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
// Dates are "YYYY-MM-DD" strings; arithmetic runs on UTC days, so no time zone or DST can shift a day.
const toDay = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) / 86_400_000;
const fromDay = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const addDays = (s: string, n: number) => fromDay(toDay(s) + n);
const clampDay = (s: string, lo: string, hi: string) => (s < lo ? lo : s > hi ? hi : s);
/** "2026-03-02" -> "02 Mar 2026". */
function fmtDay(iso: string) {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d} ${MONTHS[Number(m) - 1]} ${y}` : "—";
}
function addMonths(s: string, n: number) {
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return `${yy}-${String(mm + 1).padStart(2, "0")}-${String(Math.min(Number(s.slice(8, 10)), last)).padStart(2, "0")}`;
}

interface DateFieldProps {
  id: string; label: string; value: string; min: string; max: string; onChange: (v: string) => void;
  /** The other end of the range, shaded in the calendar together with the days between. */
  rangeFrom?: string; rangeTo?: string;
  /** Value the footer button resets to (the earliest or latest date in the data). */
  edge: string; edgeLabel: string;
}

/**
 * A date filter: a button showing "02 Mar 2026" that opens a calendar in a popover (fades and
 * scales in; no browser picker, so it looks and moves the same everywhere). Days outside min..max
 * are disabled. Keyboard: arrows move a day / week, PageUp/PageDown a month, Home/End the week,
 * Enter or Space picks, Esc closes and returns focus to the button.
 */
export function DateField({ id, label, value, min, max, onChange, rangeFrom, rangeTo, edge, edgeLabel }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState(value || min);          // day with the keyboard focus
  const [alignEnd, setAlignEnd] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const show = () => {
    // Open towards the side that has room, so the calendar never leaves the screen.
    const r = root.current?.getBoundingClientRect();
    setAlignEnd(!!r && r.left + 292 > window.innerWidth - 8 && r.right - 292 >= 8);
    setFocus(clampDay(value || min, min, max));
    setOpen(true);
  };
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); };
  const pick = (d: string) => { onChange(d); close(); };

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  // Keep DOM focus on the focused day while the calendar is open.
  useEffect(() => {
    if (open) grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus({ preventScroll: true });
  }, [open, focus]);

  const monthStart = `${focus.slice(0, 7)}-01`;
  const lead = new Date(toDay(monthStart) * 86_400_000).getUTCDay();
  const first = addDays(monthStart, -lead);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const canPrev = monthStart > min;                         // the previous month has a day >= min
  const canNext = addMonths(monthStart, 1) <= max;
  const lo = rangeFrom ?? value, hi = rangeTo ?? value;

  const onKey = (e: React.KeyboardEvent) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(focus, -1), ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7), ArrowDown: () => addDays(focus, 7),
      PageUp: () => addMonths(focus, -1), PageDown: () => addMonths(focus, 1),
      Home: () => addDays(focus, -new Date(toDay(focus) * 86_400_000).getUTCDay()),
      End: () => addDays(focus, 6 - new Date(toDay(focus) * 86_400_000).getUTCDay()),
    };
    if (moves[e.key]) { e.preventDefault(); setFocus(clampDay(moves[e.key](), min, max)); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  };

  return (
    <div ref={root} className="cb-datefield">
      <label className="cb-label" htmlFor={id}>{label}</label>
      <button ref={btn} id={id} type="button" className="cb-date-btn" aria-haspopup="dialog" aria-expanded={open}
              data-value={value} onClick={() => (open ? close() : show())}
              onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); show(); } }}>
        <CalendarDays className="cb-date-icon" size={16} aria-hidden />
        <span className="cb-date-text">{fmtDay(value)}</span>
        <ChevronDown className="cb-date-chev" size={15} aria-hidden />
      </button>
      {open && (
        <div className="cb-cal" role="dialog" aria-modal="false" aria-labelledby={titleId} data-align={alignEnd ? "end" : "start"}
             onKeyDown={onKey}>
          <div className="cb-cal-head">
            <button type="button" className="cb-cal-nav" aria-label="Previous month" disabled={!canPrev}
                    onClick={() => setFocus(clampDay(addMonths(focus, -1), min, max))}><ChevronLeft size={16} aria-hidden /></button>
            <div id={titleId} className="cb-cal-title" aria-live="polite">
              {MONTHS_LONG[Number(focus.slice(5, 7)) - 1]} {focus.slice(0, 4)}
            </div>
            <button type="button" className="cb-cal-nav" aria-label="Next month" disabled={!canNext}
                    onClick={() => setFocus(clampDay(addMonths(focus, 1), min, max))}><ChevronRight size={16} aria-hidden /></button>
          </div>
          <div className="cb-cal-week" aria-hidden>{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
          <div ref={grid} key={monthStart} className="cb-cal-grid" role="grid" aria-labelledby={titleId}>
            {cells.map((d) => {
              const out = d.slice(0, 7) !== focus.slice(0, 7);
              const disabled = d < min || d > max;
              const selected = d === value;
              const inRange = !!lo && !!hi && d >= lo && d <= hi;
              const isEnd = d === lo || d === hi;
              return (
                <button key={d} type="button" role="gridcell" data-day={d} tabIndex={d === focus ? 0 : -1}
                        className="cb-cal-day" data-out={out || undefined} data-range={inRange || undefined}
                        data-end={isEnd || undefined} aria-selected={selected} disabled={disabled}
                        aria-label={fmtDay(d)} onClick={() => pick(d)}>
                  {Number(d.slice(8, 10))}
                </button>
              );
            })}
          </div>
          <div className="cb-cal-foot">
            <span>{fmtDay(min)} – {fmtDay(max)}</span>
            <button type="button" className="cb-cal-reset" onClick={() => pick(edge)}>{edgeLabel}</button>
          </div>
        </div>
      )}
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
  const cols = ["minmax(150px,1.2fr)", "minmax(150px,1.2fr)"];
  if (cities) cols.push("minmax(180px,1.6fr)");
  if (statuses) cols.push("minmax(170px,1.3fr)");
  cols.push("auto");
  return (
    <div className="cb-filterbar" style={{ display: "grid", gap: 10, alignItems: "end", gridTemplateColumns: cols.join(" ") }}>
      <DateField id="f-from" label="Closure date from" value={from} min={lo} max={to || hi} rangeFrom={from} rangeTo={to}
                 edge={lo} edgeLabel="Earliest date" onChange={(v) => setDate("from", v)} />
      <DateField id="f-to" label="Closure date to" value={to} min={from || lo} max={hi} rangeFrom={from} rangeTo={to}
                 edge={hi} edgeLabel="Latest date" onChange={(v) => setDate("to", v)} />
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
