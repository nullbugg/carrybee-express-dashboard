"use client";
/**
 * ECharts in React: one instance per chart. It is drawn when it first comes into view and replays its
 * entrance animation every time it comes back into view (zoom is kept), redrawn with animation when data or
 * theme change, and resized whenever its box changes (window, sidebar, the section expand panel).
 * Only the chart types used are bundled. Interactions: tooltips on hover, legend toggles, Ctrl + wheel
 * zoom and drag-to-pan on time and scatter axes, and a toolbar (zoom in / out, reset, download PNG).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import * as echarts from "echarts/core";
import { BarChart, BoxplotChart, HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
import {
  DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";
import { Download, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useChartTokens } from "../theme";
import { onViewChange } from "../reveal";
import type { ChartTokens } from "@/lib/theme";

echarts.use([BarChart, BoxplotChart, HeatmapChart, LineChart, ScatterChart, DataZoomComponent, GridComponent,
  LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, CanvasRenderer]);

export type Option = EChartsOption;
export type ClickParams = { name?: string; data?: unknown; seriesName?: string; dataIndex?: number; value?: unknown };

interface Props {
  option: (t: ChartTokens) => Option;
  /** Recompute the option when this changes (the data). */
  deps: unknown;
  height: number;
  /** In the expanded section, take the free height of the panel. */
  grow?: boolean;
  onClick?: (p: ClickParams) => void;
  ariaLabel: string;
  style?: CSSProperties;
}

const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "chart";

export function Chart({ option, deps, height, grow = true, onClick, ariaLabel, style }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const click = useRef(onClick);
  const [ready, setReady] = useState(false);
  const [seen, setSeen] = useState(false);
  const [zoomable, setZoomable] = useState(false);
  const lastOpt = useRef<Option | null>(null);
  const t = useChartTokens();
  useEffect(() => { click.current = onClick; }, [onClick]);

  // Draw when first seen; on every later return to the screen, play the entrance animation again.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let entries = 0;
    return onViewChange(el, (inView) => {
      if (!inView) return;
      entries += 1;
      if (entries === 1) { setSeen(true); return; }
      const chart = inst.current, opt = lastOpt.current;
      if (!chart || !opt || reduced()) return;
      const dz = ((chart.getOption().dataZoom ?? []) as { start?: number; end?: number }[]).map((z) => [z.start, z.end]);
      chart.clear();
      chart.setOption(opt, { notMerge: true });
      dz.forEach(([start, end], i) => {
        if (start !== undefined && end !== undefined && (start > 0 || end < 100)) {
          chart.dispatchAction({ type: "dataZoom", dataZoomIndex: i, start, end });
        }
      });
    }, 0.12);
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || !seen) return;
    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    inst.current = chart;
    (el as HTMLDivElement & { __chart?: echarts.ECharts }).__chart = chart;   // for browser tests
    chart.on("click", (p) => click.current?.(p as ClickParams));
    let frame = 0;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => chart.resize({ animation: { duration: reduced() ? 0 : 250 } }));
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    window.addEventListener("cb-section-resize", resize);
    setReady(true);
    return () => {
      ro.disconnect();
      window.removeEventListener("cb-section-resize", resize);
      cancelAnimationFrame(frame);
      chart.dispose();
      inst.current = null;
    };
  }, [seen]);

  useEffect(() => {
    const chart = inst.current;
    if (!chart || !ready) return;
    const opt = option(t);
    lastOpt.current = { animation: !reduced(), ...opt } as Option;
    const dz = (opt as { dataZoom?: unknown[] }).dataZoom;
    setZoomable(Array.isArray(dz) && dz.length > 0);
    chart.setOption({ animation: !reduced(), ...opt } as Option,
      { replaceMerge: ["series", "xAxis", "yAxis", "dataZoom", "visualMap", "legend"] });
    // option is rebuilt from deps; listing it would redraw on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps, t, ready]);

  /** Zoom the data window in (factor < 1) or out (> 1) around its centre. */
  const zoom = useCallback((factor: number) => {
    const chart = inst.current;
    if (!chart) return;
    const dz = (chart.getOption().dataZoom ?? []) as { start?: number; end?: number }[];
    dz.forEach((z, i) => {
      const s = z.start ?? 0, e = z.end ?? 100, c = (s + e) / 2;
      const half = Math.min(50, Math.max(2.5, ((e - s) * factor) / 2));
      const start = Math.max(0, Math.min(100 - 2 * half, c - half));
      chart.dispatchAction({ type: "dataZoom", dataZoomIndex: i, start, end: start + 2 * half });
    });
  }, []);

  const reset = useCallback(() => {
    const chart = inst.current;
    if (!chart) return;
    const dz = (chart.getOption().dataZoom ?? []) as unknown[];
    dz.forEach((_, i) => chart.dispatchAction({ type: "dataZoom", dataZoomIndex: i, start: 0, end: 100 }));
    chart.dispatchAction({ type: "legendAllSelect" });
  }, []);

  const download = useCallback(() => {
    const chart = inst.current;
    if (!chart) return;
    const a = document.createElement("a");
    a.href = chart.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: t.surface });
    a.download = `${slug(ariaLabel)}.png`;
    a.click();
  }, [ariaLabel, t.surface]);

  return (
    <div ref={wrap} className="cb-chart" data-grow={grow ? "" : undefined} style={{ height, ...style }}>
      {!ready && <div className="cb-chart-skel" aria-hidden />}
      <div ref={box} role="img" aria-label={ariaLabel} style={{ position: "absolute", inset: 0 }} />
      {ready && (
        <div className="cb-chart-tools" role="toolbar" aria-label={`${ariaLabel}: chart tools`}>
          {zoomable && <>
            <button type="button" onClick={() => zoom(0.6)} aria-label="Zoom in" data-tip="Zoom in"><ZoomIn aria-hidden /></button>
            <button type="button" onClick={() => zoom(1.6)} aria-label="Zoom out" data-tip="Zoom out"><ZoomOut aria-hidden /></button>
          </>}
          <button type="button" onClick={reset} aria-label="Reset view" data-tip="Reset view"><RotateCcw aria-hidden /></button>
          <button type="button" onClick={download} aria-label="Download as PNG" data-tip="Download PNG"><Download aria-hidden /></button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- shared option pieces
export const FONT = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";

export function base(t: ChartTokens, extra: { legend?: boolean; zoom?: "x" | "xy" | false; grid?: object; yName?: boolean; xName?: boolean } = {}): Option {
  return {
    textStyle: { fontFamily: FONT, color: t.text2, fontSize: 12 },
    animationDuration: 900, animationDurationUpdate: 550, animationEasing: "cubicOut", animationEasingUpdate: "cubicInOut",
    // top: room for the chart toolbar (and legend); left/bottom: room for axis titles, which containLabel leaves out
    grid: { left: extra.yName ? 30 : 8, right: 16, top: extra.legend ? 44 : 32, bottom: extra.xName ? 28 : 8, containLabel: true, ...extra.grid },
    legend: extra.legend ? {
      top: 0, left: 0, icon: "roundRect", itemWidth: 14, itemHeight: 8,
      textStyle: { color: t.text2, fontSize: 11 }, inactiveColor: t.axis,
    } : undefined,
    tooltip: {
      backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, padding: [8, 10],
      textStyle: { color: t.text, fontSize: 12, fontFamily: FONT },
      extraCssText: "border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.25);",
    },
    dataZoom: extra.zoom ? [
      { type: "inside", xAxisIndex: 0, zoomOnMouseWheel: "ctrl", moveOnMouseMove: true, moveOnMouseWheel: false, preventDefaultMouseMove: false },
      ...(extra.zoom === "xy" ? [{ type: "inside" as const, yAxisIndex: 0, zoomOnMouseWheel: "ctrl" as const, moveOnMouseMove: true, moveOnMouseWheel: false, preventDefaultMouseMove: false }] : []),
    ] : [],
  };
}

export function axisCommon(t: ChartTokens) {
  return {
    axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false },
    axisLabel: { color: t.text2, fontSize: 11, hideOverlap: true }, nameTextStyle: { color: t.text2, fontSize: 11 },
    splitLine: { lineStyle: { color: t.grid } },
  };
}

export const pct0 = (v: number) => `${Math.round(v * 100)}%`;
