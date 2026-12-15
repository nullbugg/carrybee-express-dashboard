"use client";
/**
 * Scroll reveal: sections, KPI tiles, notes and insights animate in EVERY time they come into view
 * (not all at once on page load). What is on screen first animates right away (staggered); the rest
 * waits until it is scrolled to (or its tab is opened). An element that leaves the screen completely is
 * reset, so it animates again when it comes back. New elements after a navigation are picked up too.
 * Without JavaScript, with reduced motion, or in print, everything is simply shown.
 */
import { useEffect } from "react";

const SEL = ".cb-card, .cb-kpi, .cb-note, .cb-insight, .cb-empty";

export function RevealObserver() {
  useEffect(() => {
    const root = document.documentElement;
    if (!("IntersectionObserver" in window) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      root.removeAttribute("data-js");
      return;
    }
    const io = new IntersectionObserver((entries) => {
      // Left the screen completely: reset (never the open expand panel, which is always on screen).
      entries.filter((e) => !e.isIntersecting).forEach((e) => {
        const el = e.target as HTMLElement;
        if (el.hasAttribute("data-open")) return;
        el.removeAttribute("data-in");
        el.removeAttribute("data-played");
      });
      const shown = entries.filter((e) => e.isIntersecting && e.intersectionRatio >= 0.06 && !e.target.hasAttribute("data-in"))
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
      shown.forEach((e, k) => {
        const el = e.target as HTMLElement;
        el.style.setProperty("--d", `${Math.min(k, 10) * 70}ms`);
        el.setAttribute("data-in", "");
      });
    }, { threshold: [0, 0.06] });
    // Only elements React has already hydrated are touched (streamed sections hydrate a little later);
    // changing server-rendered markup before that would not match what React expects.
    const hydrated = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));
    const seen = new WeakSet<Element>();
    let retry = 0, tries = 0;
    const scan = () => {
      let waiting = false;
      document.querySelectorAll(SEL).forEach((el) => {
        if (seen.has(el)) return;
        if (!hydrated(el)) { waiting = true; return; }
        seen.add(el);
        io.observe(el);
      });
      clearTimeout(retry);
      if (waiting && tries++ < 100) retry = window.setTimeout(scan, 100);
      else if (!waiting) tries = 0;
    };
    scan();
    let raf = 0;
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(scan); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); clearTimeout(retry); };
  }, []);
  return null;
}

/** Calls back once when the element first comes into view. */
export function onFirstView(el: Element, cb: () => void, threshold = 0.15): () => void {
  if (!("IntersectionObserver" in window)) { cb(); return () => {}; }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); cb(); }
  }, { rootMargin: "0px 0px -6% 0px", threshold });
  io.observe(el);
  return () => io.disconnect();
}

/**
 * Calls back with true each time the element comes into view, and false when it has left the screen
 * completely (count-ups and charts replay their animation on every return).
 */
export function onViewChange(el: Element, cb: (inView: boolean) => void, threshold = 0.15): () => void {
  if (!("IntersectionObserver" in window)) { cb(true); return () => {}; }
  let state: boolean | null = null;
  const io = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1];
    const next = e.isIntersecting && e.intersectionRatio >= threshold ? true : !e.isIntersecting ? false : state;
    if (next !== null && next !== state) { state = next; cb(next); }
  }, { threshold: [0, threshold] });
  io.observe(el);
  return () => io.disconnect();
}
