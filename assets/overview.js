/* Overview page motion (no libraries). Injected by components/motion.py on the Overview only.
 *
 * Principles
 * - The server HTML is always the final, correct state. This script only animates towards it:
 *   KPI numbers count up and end on the exact server text; bars animate to the server width.
 * - Animations run when something is new: a fresh visit (numbers from 0), or a value that
 *   changed after a filter (numbers and bars move from the previous value). Reruns that do not
 *   change a value replay nothing, because Streamlit keeps the same DOM nodes.
 * - Cards below the fold appear when scrolled to; each chart's entrance runs once per visit.
 * - prefers-reduced-motion, missing Web Animations support or any error: nothing is animated.
 */
(function () {
  "use strict";
  var W = window, D = document;
  if (!W.matchMedia || W.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!Element.prototype.animate || !W.IntersectionObserver || !W.MutationObserver) return;

  var S = W.__cbOv || (W.__cbOv = { vals: {}, mo: null, io: null, raf: 0, slot: 0 });
  var EASE = "cubic-bezier(.22,1,.36,1)";
  var CARD = '[class*="st-key-card_"]';

  function schedule() {
    if (S.raf) return;
    S.raf = W.requestAnimationFrame(function () {
      S.raf = 0;
      try { scan(); } catch (e) { /* never break the page */ }
    });
  }

  function scan() {
    var marker = D.querySelector(".cb-ov-marker");
    if (!marker) return;                       // not on the Overview
    if (!marker.__cbSeen) {                    // new visit: count from zero, restart the stagger
      marker.__cbSeen = true;
      S.vals = {};
      S.slot = 0;
    }
    counts();
    bars();
    cards();
    charts();
  }

  /* ---------- KPI numbers ---------- */
  function counts() {
    D.querySelectorAll("[data-cb-count]").forEach(function (el) {
      var v = el.getAttribute("data-cb-count");
      if (el.__cbV === v) return;
      el.__cbV = v;
      var key = el.getAttribute("data-cb-key"), to = parseFloat(v);
      var from = Object.prototype.hasOwnProperty.call(S.vals, key) ? S.vals[key] : 0;
      S.vals[key] = to;
      var tn = el.firstChild;
      if (!tn || tn.nodeType !== 3 || !isFinite(to) || from === to) return;
      var finalText = tn.nodeValue;
      var dec = +(el.getAttribute("data-cb-dec") || 0), suffix = el.getAttribute("data-cb-suffix") || "";
      var delay = +(el.getAttribute("data-cb-delay") || 0), dur = 1100, t0 = W.performance.now(), last;
      var fmt = function (x) {
        return x.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suffix;
      };
      var step = function (now) {
        if (last !== undefined && tn.nodeValue !== last) return;   // Streamlit wrote a newer value: stop
        var p = Math.min(1, Math.max(0, (now - t0 - delay) / dur));
        var e = 1 - Math.pow(1 - p, 4);
        last = p < 1 ? fmt(from + (to - from) * e) : finalText;    // always end on the server text
        tn.nodeValue = last;
        if (p < 1) W.requestAnimationFrame(step);
      };
      step(t0);
    });
  }

  /* ---------- progress bars (width %) and segmented bar (flex-grow share) ---------- */
  function bars() {
    D.querySelectorAll("[data-cb-w]").forEach(function (el) {
      var v = el.getAttribute("data-cb-w");
      if (el.__cbV === v) return;
      el.__cbV = v;
      var key = el.getAttribute("data-cb-key"), to = parseFloat(v);
      var from = Object.prototype.hasOwnProperty.call(S.vals, key) ? S.vals[key] : 0;
      S.vals[key] = to;
      if (!isFinite(to) || from === to) return;
      var a = {}, b = {};
      if (el.getAttribute("data-cb-prop") === "flexGrow") { a.flexGrow = from; b.flexGrow = to; }
      else { a.width = from + "%"; b.width = to + "%"; }
      el.animate([a, b], { duration: 1100, delay: +(el.getAttribute("data-cb-delay") || 0),
                           easing: EASE, fill: "backwards" });
    });
  }

  /* ---------- cards: staggered entrance, below-the-fold ones on scroll ---------- */
  function nextDelay() {
    var now = W.performance.now(), d = Math.max(0, S.slot - now);
    S.slot = now + d + 90;
    return d;
  }

  function reveal(card) {
    card.setAttribute("data-cb-reveal", "in");
    card.__cbDelay = nextDelay();
    card.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }],
                 { duration: 650, delay: card.__cbDelay, easing: EASE, fill: "backwards" });
    card.__cbStart = W.performance.now();
    charts();
  }

  function io() {
    if (!S.io) {
      S.io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { S.io.unobserve(e.target); reveal(e.target); }
        });
      }, { rootMargin: "0px 0px -4% 0px", threshold: 0.06 });
    }
    return S.io;
  }

  function cards() {
    var vh = W.innerHeight || D.documentElement.clientHeight;
    D.querySelectorAll(CARD).forEach(function (c) {
      if (c.__cbCard) return;
      c.__cbCard = true;
      if (c.getBoundingClientRect().top < vh * 0.96) reveal(c);
      else { c.setAttribute("data-cb-reveal", "pending"); io().observe(c); }
    });
  }

  /* ---------- charts: entrance once per chart node ---------- */
  function charts() {
    D.querySelectorAll(CARD + '[data-cb-reveal="in"] .js-plotly-plot').forEach(function (gd) {
      if (gd.__cbChart || !gd._fullLayout || !gd.querySelector(".main-svg .overplot, .main-svg .plot")) return;
      gd.__cbChart = true;
      var card = gd.closest(CARD);
      var remaining = card ? Math.max(0, (card.__cbDelay || 0) - (W.performance.now() - (card.__cbStart || 0))) : 0;
      gd.setAttribute("data-cb-prep", "");
      W.requestAnimationFrame(function () {
        W.requestAnimationFrame(function () {
          try { animateChart(gd, remaining + 120); }
          catch (e) { /* leave the chart as drawn */ }
          finally { gd.removeAttribute("data-cb-prep"); }
        });
      });
    });
  }

  function fade(nodes, delay, dur) {
    nodes.forEach(function (n) {
      n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay: delay, easing: "ease-out", fill: "backwards" });
    });
  }

  function animateChart(gd, delay) {
    var end = delay;
    // Bars grow from the baseline, one after another.
    gd.querySelectorAll(".barlayer .trace").forEach(function (tr) {
      var d0 = tr.__data__ && tr.__data__[0], horizontal = d0 && d0.trace && d0.trace.orientation === "h";
      var pts = Array.prototype.slice.call(tr.querySelectorAll("g.point > path"));
      if (horizontal) pts.reverse();                       // Plotly draws bottom-up; grow top-down
      var n = pts.length, step = n > 1 ? Math.min(110, 700 / n) : 0;
      pts.forEach(function (p, k) {
        p.style.transformBox = "fill-box";
        p.style.transformOrigin = horizontal ? "0% 50%" : "50% 100%";
        p.animate([{ transform: horizontal ? "scaleX(0)" : "scaleY(0)" }, { transform: "none" }],
                  { duration: 800, delay: delay + k * step, easing: EASE, fill: "backwards" });
      });
      end = Math.max(end, delay + n * step + 500);
      fade(tr.querySelectorAll("text"), delay + n * step + 450, 350);
    });
    // Lines draw left to right (chronological order); markers appear as the line reaches them.
    gd.querySelectorAll(".scatterlayer .trace").forEach(function (tr) {
      var DUR = 1300, line = tr.querySelector("path.js-line");
      if (line) {
        line.setAttribute("pathLength", "1000");
        line.animate([{ strokeDasharray: "1000 1000", strokeDashoffset: 1000 },
                      { strokeDasharray: "1000 1000", strokeDashoffset: 0 }],
                     { duration: DUR, delay: delay, easing: "cubic-bezier(.45,0,.25,1)", fill: "backwards" });
      }
      var pts = tr.querySelectorAll(".points path.point"), n = pts.length;
      pts.forEach(function (p, k) {
        p.animate([{ opacity: 0 }, { opacity: 1 }],
                  { duration: 260, delay: delay + (n > 1 ? DUR * k / (n - 1) : 0), easing: "ease-out", fill: "backwards" });
      });
      end = Math.max(end, delay + DUR);
    });
    // Heatmap: cells sweep in from the top, then the numbers.
    gd.querySelectorAll(".heatmaplayer image, .hm image").forEach(function (img) {
      img.animate([{ opacity: 0, clipPath: "inset(0 0 100% 0)" }, { opacity: 1, clipPath: "inset(0 0 0% 0)" }],
                  { duration: 900, delay: delay, easing: EASE, fill: "backwards" });
      end = Math.max(end, delay + 600);
    });
    fade(gd.querySelectorAll(".heatmaplayer text, .hm text"), delay + 550, 400);
    // Reference lines, their labels and the colour bar follow the data.
    fade(gd.querySelectorAll(".shapelayer path, .annotation, .colorbar"), Math.min(end, delay + 900), 450);
  }

  // Numbers and bars react in the same microtask as Streamlit's DOM update, i.e. before the
  // browser paints the new value, so a changed KPI never flashes its final text first.
  function onMutation() {
    try {
      var m = D.querySelector(".cb-ov-marker");
      if (m && m.__cbSeen) { counts(); bars(); }
    } catch (e) { /* never break the page */ }
    schedule();
  }

  if (!S.mo) {
    S.mo = new MutationObserver(function () { onMutation(); });
    S.mo.observe(D.body, { childList: true, subtree: true, attributes: true,
                           attributeFilter: ["data-cb-count", "data-cb-w"] });
  }
  schedule();
})();
