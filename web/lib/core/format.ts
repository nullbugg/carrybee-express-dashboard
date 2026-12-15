/**
 * Display formatting, identical to the Streamlit app (utils/formatting.py and the f-strings in the
 * pages). Ratios are 0-1 numbers shown as percentages. Python rounds the exact binary value half to
 * even ("6.25" -> "6.2"), JavaScript's toFixed rounds such ties up; fixed() below follows Python, so
 * every figure reads the same as before.
 */
export const DASH = "–";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function missing(v: number | null | undefined): v is null | undefined {
  return v === null || v === undefined || Number.isNaN(v);
}

/** Python format(x, f".{d}f"): correctly rounded, ties to even on the exact binary value. */
export function fixed(x: number, d: number): string {
  if (!Number.isFinite(x)) return String(x);
  const neg = x < 0 || Object.is(x, -0);
  const exact = Math.abs(x).toPrecision(100);           // exact decimal expansion of the double
  if (exact.includes("e")) return (neg ? "-" : "") + Math.abs(x).toFixed(d);   // |x| < 1e-6: no ties

  const [int, fracRaw = ""] = exact.split(".");
  let frac = fracRaw;
  frac = frac.padEnd(d + 1, "0");
  let keep = int + frac.slice(0, d);
  const rest = frac.slice(d);
  const first = rest.charCodeAt(0) - 48;
  const tail = rest.slice(1).replace(/0+$/, "");
  let up = false;
  if (first > 5 || (first === 5 && tail.length > 0)) up = true;
  else if (first === 5 && tail.length === 0) up = (keep.charCodeAt(keep.length - 1) - 48) % 2 === 1;
  if (up) {
    const digits = keep.split("").map(Number);
    let i = digits.length - 1;
    while (i >= 0) {
      if (digits[i] === 9) { digits[i] = 0; i--; } else { digits[i]++; break; }
    }
    keep = (i < 0 ? "1" : "") + digits.join("");
  }
  const intLen = keep.length - d;
  let out = d > 0 ? `${keep.slice(0, intLen)}.${keep.slice(intLen)}` : keep;
  out = out.replace(/^0+(?=\d)/, "");
  return (neg ? "-" : "") + out;                         // Python keeps the sign: -0.04 -> "-0.0"
}

/** Python round() to an integer (ties to even). */
export function pyRound(x: number): number {
  return Number(fixed(x, 0));
}

function group(intText: string): string {
  return intText.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** f"{v:,}" / f"{v:,.{d}f}" */
export function comma(x: number, d = 0): string {
  const s = fixed(x, d);
  const neg = s.startsWith("-");
  const [i, f] = (neg ? s.slice(1) : s).split(".");
  return (neg ? "-" : "") + group(i) + (f !== undefined ? `.${f}` : "");
}

export function fmtInt(v: number | null | undefined): string {
  return missing(v) ? DASH : comma(pyRound(v));
}

/** 0.6757 -> "67.6%". NaN (zero denominator) -> "–". */
export function fmtPct(ratio: number | null | undefined, decimals = 1): string {
  return missing(ratio) ? DASH : `${fixed(ratio * 100, decimals)}%`;
}

export function fmtHours(v: number | null | undefined, decimals = 1): string {
  return missing(v) ? DASH : `${comma(v, decimals)} h`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** "%d %b %Y %H:%M" or "%d %b %Y" of a UTC epoch (the naive source time). */
export function fmtDt(ms: number | null | undefined, withTime = true): string {
  if (missing(ms)) return DASH;
  const d = new Date(ms);
  const day = `${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return withTime ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : day;
}

/** strftime-like helpers used in chart labels: "%d %b", "%a %d %b %Y". */
export function fmtDayMonth(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]}`;
}

export function fmtWeekday(ms: number): string {
  const d = new Date(ms);
  return `${DAYS[d.getUTCDay()]} ${fmtDt(ms, false)}`;
}

export function fmtDateRange(start: number, end: number): string {
  return `${fmtDt(start, false)} – ${fmtDt(end, false)}`;
}
