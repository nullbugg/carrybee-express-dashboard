"use client";
/**
 * KPI number that counts up to its value: from 0 every time its tile comes into view, from the
 * previous value when a filter changes it while it is on screen. It always ends on the exact server-formatted text (e.g.
 * "67.6%", "1,234", "38.8 h"), and shows that text at once with reduced motion or when the value is
 * not a number.
 */
import { useEffect, useRef, useState } from "react";
import { comma, fixed } from "@/lib/core/format";
import { onViewChange } from "./reveal";

interface Props { text: string; value?: number | null; decimals?: number; suffix?: string; delay?: number }

function render(v: number, decimals: number, suffix: string) {
  return (suffix === "%" ? fixed(v, decimals) : comma(v, decimals)) + suffix;
}

const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function CountUp({ text, value, decimals = 0, suffix = "", delay = 0 }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);
  const [shown, setShown] = useState(text);
  const [run, setRun] = useState(0);              // +1 each time the tile comes into view

  // Off screen: hold at 0 (the tile itself is hidden then), so it counts up again when it is back.
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || value === null || value === undefined || !Number.isFinite(value)) { setRun(1); return; }
    return onViewChange(el, (inView) => {
      if (inView) setRun((r) => r + 1);
      else { prev.current = null; setShown(render(0, decimals, suffix)); }
    }, 0.2);
    // registered once; the callback only uses stable setters and the formatting props
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The start value is set in the same frame the count starts, so the final number never flashes
  // first; the effect drives an animation-frame loop (an external system).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!run) return;
    const target = value;
    if (target === null || target === undefined || !Number.isFinite(target) || reduced()) {
      setShown(text);
      prev.current = target ?? null;
      return;
    }
    const from = prev.current ?? 0;
    const first = prev.current === null;
    prev.current = target;
    if (from === target) { setShown(text); return; }
    const tile = ref.current?.closest<HTMLElement>(".cb-kpi");
    const reveal = first && tile ? parseFloat(getComputedStyle(tile).getPropertyValue("--d")) || 0 : 0;
    let raf = 0;
    const dur = 950, start = performance.now() + (first ? reveal + 150 : 0);
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / dur));
      const e = 1 - Math.pow(1 - t, 4);                  // ease-out
      if (t >= 1) { setShown(text); return; }
      setShown(render(from + (target - from) * e, decimals, suffix));
      raf = requestAnimationFrame(tick);
    };
    setShown(render(from, decimals, suffix));
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, text, value, decimals, suffix, delay]);
  /* eslint-enable react-hooks/set-state-in-effect */
  return <span ref={ref} aria-label={text}>{shown}</span>;
}
