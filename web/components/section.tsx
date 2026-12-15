"use client";
/**
 * A glass card (section). Sections that hold a graph get an expand button: it opens the WHOLE
 * section (title, description, charts, legends, meters, tables, notes) as a large centred panel over
 * a dimmed, blurred page. It is the same live section, moved, not a copy: every chart keeps its
 * state, tooltips, zoom/pan and click-to-filter, and is redrawn at the panel size. A placeholder keeps
 * the section's place, so nothing behind it moves. Close with ×, Esc or a click on the backdrop;
 * focus stays inside while open and returns to the expand button. Both themes; reduced motion = no
 * animation. Nothing is fetched or recomputed to open or close.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";

const EASE = "cubic-bezier(.22,1,.36,1)";
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

interface Props {
  title?: string; sub?: string; children: ReactNode; index?: number;
  /** Section holds a graph: show the expand button. */
  expand?: boolean;
  /** No chart to grow in the panel (bars and meters only): the panel fits its content. */
  fit?: boolean;
  className?: string; style?: CSSProperties; id?: string;
}

export function Section({ title, sub, children, index = 0, expand = false, fit = false, className = "", style, id }: Props) {
  const ref = useRef<HTMLElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [placeholder, setPlaceholder] = useState<number | null>(null);
  const first = useRef<DOMRect | null>(null);
  const returnFocus = useRef(false);

  const doOpen = useCallback(() => {
    const el = ref.current;
    if (!el || document.documentElement.hasAttribute("data-sx-open")) return;
    first.current = el.getBoundingClientRect();
    el.setAttribute("data-played", "");          // its entrance animation must not replay when it closes
    setPlaceholder(first.current.height);
    setOpen(true);
  }, []);

  // FLIP: from the section's place on the page to the centred panel.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || closing || !el || !first.current) return;
    document.documentElement.setAttribute("data-sx-open", "");
    const a = first.current, b = el.getBoundingClientRect();
    first.current = null;
    if (!reduced() && el.animate) {
      // Grow out of the section's place: one uniform scale (text and charts keep their proportions).
      const sc = Math.max(0.35, Math.min(1, a.width / b.width));
      const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
      el.animate([
        { transformOrigin: "50% 50%", opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(${sc})` },
        { transformOrigin: "50% 50%", opacity: 1, offset: 0.55 },
        { transformOrigin: "50% 50%", opacity: 1, transform: "none" },
      ], { duration: 480, easing: EASE });
    }
    closeBtn.current?.focus({ preventScroll: true });
    window.dispatchEvent(new Event("cb-section-resize"));
  }, [open, closing]);

  const doClose = useCallback(() => {
    const el = ref.current, ph = holder.current;
    if (!el || !open || closing) return;
    setClosing(true);
    const finish = () => {
      returnFocus.current = true;
      setOpen(false); setClosing(false); setPlaceholder(null);
      document.documentElement.removeAttribute("data-sx-open");
      requestAnimationFrame(() => window.dispatchEvent(new Event("cb-section-resize")));
    };
    if (reduced() || !el.animate || !ph) { finish(); return; }
    // Shrink back toward the section's place (uniform scale) while the backdrop fades out ...
    const from = el.getBoundingClientRect(), to = ph.getBoundingClientRect();
    const sc = Math.max(0.35, Math.min(1, to.width / from.width));
    const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const anim = el.animate([
      { transformOrigin: "50% 50%", opacity: 1, transform: "none" },
      { transformOrigin: "50% 50%", opacity: 1, offset: 0.35 },
      { transformOrigin: "50% 50%", opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(${sc})` },
    ], { duration: 380, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" });
    anim.onfinish = () => {
      finish();
      // ... then the section settles into its place, with a short accent glow to show where it went.
      requestAnimationFrame(() => {
        anim.cancel();
        el.animate([
          { opacity: 0, transform: "scale(.965)", boxShadow: "0 0 0 0 transparent" },
          { opacity: 1, transform: "none", boxShadow: "0 0 0 3px var(--cb-accent-soft), var(--cb-shadow-hover)", offset: 0.55 },
          { opacity: 1, transform: "none", boxShadow: "var(--cb-shadow)" },
        ], { duration: 900, easing: EASE });
      });
    };
  }, [open, closing]);

  // Esc closes; Tab stays inside the open section.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      if (!el) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); doClose(); return; }
      if (e.key !== "Tab") return;
      const f = [...el.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
        .filter((n) => !(n as HTMLButtonElement).disabled && n.offsetParent !== null);
      if (!f.length) return;
      const a = document.activeElement, firstEl = f[0], lastEl = f[f.length - 1];
      if (!el.contains(a)) { e.preventDefault(); firstEl.focus(); }
      else if (e.shiftKey && a === firstEl) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && a === lastEl) { e.preventDefault(); firstEl.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, doClose]);

  // Back on the page: focus returns to the expand button.
  useEffect(() => {
    if (!open && returnFocus.current) {
      returnFocus.current = false;
      btn.current?.focus({ preventScroll: true });
    }
  }, [open]);

  // Leaving the page while open: put the page back.
  useEffect(() => () => document.documentElement.removeAttribute("data-sx-open"), []);

  const card = (
    <section ref={ref} id={id} className={`cb-card ${className}`} style={{ ["--i" as string]: index, ...style }}
             data-expandable={expand ? "" : undefined} data-open={open ? "" : undefined} data-fit={fit ? "" : undefined}
             role={open ? "dialog" : undefined} aria-modal={open ? true : undefined} aria-label={open ? title : undefined}>
      {title && <div className="cb-card-title">{title}</div>}
      {sub && <div className="cb-card-sub">{sub}</div>}
      <div className="cb-card-body">{children}</div>
      {expand && (
        <button ref={btn} type="button" className="cb-sxbtn" aria-label={`Expand section: ${title ?? "section"}`}
                aria-haspopup="dialog" title="Expand section" onClick={doOpen}>
          <Maximize2 aria-hidden />
        </button>
      )}
      {open && (
        <button ref={closeBtn} type="button" className="cb-sx-close" aria-label="Close" title="Close (Esc)" onClick={doClose}>
          <X aria-hidden />
        </button>
      )}
    </section>
  );

  return (
    <div ref={holder} className="cb-section-holder" style={placeholder !== null ? { height: placeholder } : undefined}>
      {card}
      {open && typeof document !== "undefined" && createPortal(
        <div className="cb-sx-backdrop" data-closing={closing ? "" : undefined} onClick={doClose}
             onWheel={(e) => e.preventDefault()} aria-hidden />, document.body)}
    </div>
  );
}
