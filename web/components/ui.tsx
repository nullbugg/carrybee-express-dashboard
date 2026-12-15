/**
 * Server-rendered building blocks shared by the pages (components/header.py, kpi_cards.py and
 * progress.py of the Streamlit app). Progress bars are always a real share of a real whole:
 * num of den, clamped to 0-100 % for drawing only; a zero denominator draws an empty bar and the
 * label says "–". The bars grow in on first view and slide to new values when filters change.
 */
import type { ReactNode } from "react";
import {
  AlertTriangle, ArrowLeftRight, Bike, Box, Building2, CalendarDays, CheckCircle2, Clock3, Database, FilterX, Info,
  LayoutDashboard, Percent, ReceiptText, Route, SearchX, ShieldCheck, Undo2, User,
} from "lucide-react";
import { CountUp } from "./count-up";
import { comma, fmtInt, fmtPct } from "@/lib/core/format";

export const ICONS = {
  box: Box, check: CheckCircle2, percent: Percent, undo: Undo2, lost: SearchX, alert: AlertTriangle, clock: Clock3,
  city: Building2, user: User, swap: ArrowLeftRight, route: Route, calendar: CalendarDays,
  overview: LayoutDashboard, bike: Bike, receipt: ReceiptText, database: Database, shield: ShieldCheck, info: Info,
} as const;
export type IconName = keyof typeof ICONS;

/** **bold** and `code` in insight / note text, rendered as elements (never as raw HTML). */
export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|`(.+?)`/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] !== undefined ? <strong key={i++}>{m[1]}</strong> : <code key={i++}>{m[2]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** A definition shown under the page description: short label, optional `code` / **bold** (see Rich). */
export interface HeaderFact { icon?: IconName; text: string }

/**
 * Page header: icon tile, eyebrow, title, a plain-language description and the definitions the
 * page relies on as small fact chips (field names in code style), so the lede stays readable.
 */
export function PageHeader({ eyebrow, title, subtitle, chip, icon = "overview", facts = [] }: {
  eyebrow: string; title: string; subtitle?: string; chip?: string; icon?: IconName; facts?: HeaderFact[];
}) {
  const Icon = ICONS[icon];
  return (
    <header className="cb-header">
      <div className="cb-header-main">
        <div className="cb-header-icon" aria-hidden><Icon size={22} strokeWidth={1.9} /></div>
        <div className="cb-header-text">
          <div className="cb-eyebrow">{eyebrow}</div>
          <h1 className="cb-title">{title}</h1>
          {subtitle && <p className="cb-subtitle">{subtitle}</p>}
          {facts.length > 0 && (
            <ul className="cb-facts" aria-label="Definitions used on this page">
              {facts.map((f) => {
                const FIcon = ICONS[f.icon ?? "info"];
                return <li key={f.text} className="cb-fact"><FIcon aria-hidden size={13} /><span><Rich text={f.text} /></span></li>;
              })}
            </ul>
          )}
        </div>
      </div>
      {chip && <span className="cb-chip"><ShieldCheck aria-hidden size={13} />{chip}</span>}
    </header>
  );
}

export function Insight({ text }: { text: string }) {
  return <div className="cb-insight"><Rich text={text} /></div>;
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="cb-note">{children}</div>;
}

export function Empty({ message = "No orders match the current filters." }: { message?: string }) {
  return <div className="cb-empty" role="status"><FilterX aria-hidden size={18} />{message}</div>;
}

export function Caption({ shown, total, description }: { shown: number; total: number; description: string }) {
  return <p className="cb-caption">Showing <b>{fmtInt(shown)}</b> of {fmtInt(total)} orders · {description}</p>;
}

// ---------------------------------------------------------------- progress
function share(frac: number): number {
  return Number.isFinite(frac) ? Math.min(Math.max(frac, 0), 1) * 100 : 0;
}

export function Meter({ frac, color, title, delay = 0 }: { frac: number; color: string; title: string; delay?: number }) {
  return (
    <div className="cb-meter" role="img" aria-label={title} title={title}>
      <span className="cb-meter-fill" style={{ width: `${share(frac)}%`, background: color, ["--d" as string]: `${delay}ms` }} />
    </div>
  );
}

/** A tile's bar for num of den, with a tooltip that says so (components/progress.kpi_meter). */
export function KpiMeter({ num, den, color, what, delay = 300 }: { num: number; den: number; color: string; what: string; delay?: number }) {
  const frac = den ? num / den : Number.NaN;
  return <Meter frac={frac} color={color} delay={delay} title={`${what}: ${fmtInt(num)} of ${fmtInt(den)} (${fmtPct(frac)})`} />;
}

export interface Segment { label: string; count: number; color: string }

/** One bar split into parts of a whole; widths are count / total. */
export function Segmented({ segments, total, unit = "orders" }: { segments: Segment[]; total: number; unit?: string }) {
  const tip = (s: Segment) => `${s.label}: ${fmtInt(s.count)} of ${fmtInt(total)} ${unit} (${fmtPct(total ? s.count / total : 0)})`;
  return (
    <>
      <div className="cb-seg" role="img"
           aria-label={segments.map((s) => `${s.label} ${fmtPct(total ? s.count / total : 0)}`).join("; ")}>
        {segments.map((s) => (
          <span key={s.label} className="cb-seg-part" title={tip(s)}
                style={{ flexGrow: total ? s.count / total : 0, background: s.color }} />
        ))}
      </div>
      <div className="cb-seg-legend">
        {segments.map((s) => (
          <div key={s.label} className="cb-seg-item" title={tip(s)}>
            <span className="cb-seg-dot" style={{ background: s.color }} />
            <span>{s.label}</span>
            <span className="cb-seg-val"><b>{fmtPct(total ? s.count / total : 0)}</b> · {fmtInt(s.count)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

export type RateRow =
  | { label: string; num: number; den: number; color?: string; total?: boolean }
  | { label: string; frac: number; detail?: string; color?: string; total?: boolean };

/** Labelled meters: "share · num of den" (components/progress.rate_rows_html). */
export function RateRows({ rows, color, noun = "breached", decimals = 1 }: { rows: RateRow[]; color: string; noun?: string; decimals?: number }) {
  return (
    <>
      {rows.map((r, i) => {
        let frac: number, detail: string, title: string;
        if ("frac" in r) {
          frac = r.frac; detail = r.detail ?? "";
          title = `${r.label}: ${fmtPct(frac, decimals)}${detail ? ` (${detail})` : ""}`;
        } else {
          frac = r.den ? r.num / r.den : Number.NaN;
          detail = `${fmtInt(r.num)} of ${fmtInt(r.den)}`;
          title = `${r.label}: ${fmtInt(r.num)} of ${fmtInt(r.den)} orders${noun ? ` ${noun}` : ""} (${fmtPct(frac, decimals)})`;
        }
        return (
          <div key={r.label} className={`cb-rate-row${r.total ? " cb-rate-total" : ""}`}>
            <div className="cb-rate-head">
              <span>{r.label}</span>
              <span className="cb-rate-val"><b>{fmtPct(frac, decimals)}</b>{detail ? ` · ${detail}` : ""}</span>
            </div>
            <Meter frac={frac} color={r.color ?? color} title={title} delay={250 + 120 * i} />
          </div>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- KPI tiles
export interface KpiItem {
  label: string; value: string; icon?: IconName; foot?: ReactNode; swatch?: string; meter?: ReactNode;
  /** count-up target: [number, decimals, suffix]; omitted = parsed from the value text */
  count?: [number, number, string] | null;
}

const NUMBER = /^(-?[\d,]*\.?\d+)(%| h)?$/;

/** Count-up target from the displayed text: '700', '1,234', '67.6%', '38.8 h' (else shown as is). */
function countSpec(value: string): [number, number, string] | null {
  const m = NUMBER.exec(value.trim());
  if (!m) return null;
  const num = m[1].replace(/,/g, "");
  return [Number(num), num.includes(".") ? num.split(".")[1].length : 0, m[2] ?? ""];
}

export function KpiRow({ items, start = 0, cols }: { items: KpiItem[]; start?: number; cols?: number }) {
  const pad = items.some((k) => k.meter);
  return (
    <div className="cb-kpis" style={{ ["--cols" as string]: cols ?? items.length }}>
      {items.map((k, i) => {
        const Icon = ICONS[k.icon ?? "box"];
        const spec = k.count === undefined ? countSpec(k.value) : k.count;
        const finite = spec && Number.isFinite(spec[0]);
        return (
          <div key={k.label} className="cb-kpi" style={{ ["--i" as string]: start + i }}>
            <div className="cb-kpi-label">
              <span className="cb-kpi-icon"><Icon aria-hidden /></span>
              {k.swatch && <span className="cb-swatch" style={{ background: k.swatch }} />}
              {k.label}
            </div>
            <div className="cb-kpi-value">
              {finite ? <CountUp text={k.value} value={spec[0]} decimals={spec[1]} suffix={spec[2]} delay={120 + 70 * (start + i)} />
                : k.value}
            </div>
            {k.meter ?? (pad ? <div className="cb-meter-gap" aria-hidden /> : null)}
            <div className="cb-kpi-foot">{k.foot}</div>
          </div>
        );
      })}
    </div>
  );
}

export { comma };
