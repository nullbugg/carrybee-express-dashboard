"use client";
/**
 * Every chart of the dashboard (components/charts.py of the Streamlit app, same encodings):
 * one y-axis per chart; thin marks; hairline grid; legends for two or more series; outcome colours
 * Delivered blue / Returned orange / Lost aqua, always labelled; tooltips everywhere.
 * Data arrives already computed on the server; these components only draw it.
 */
import { useCallback } from "react";
import type { ChartTokens } from "@/lib/theme";
import { comma, fixed, fmtDayMonth, fmtDt, fmtWeekday } from "@/lib/core/format";
import { axisCommon, base, Chart, pct0, type ClickParams, type Option } from "./base";
import { setList, useUrlUpdate } from "../url-state";

type Status = "Delivery" | "Return" | "Lost";
const LABEL: Record<Status, string> = { Delivery: "Delivered", Return: "Returned", Lost: "Lost" };
const color = (t: ChartTokens, s: Status) => (s === "Delivery" ? t.delivered : s === "Return" ? t.returned : t.lost);
const pct1 = (v: number) => `${fixed(v * 100, 1)}%`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// ---------------------------------------------------------------- Overview
export interface StatusRow { status: Status; count: number }

/** Order status distribution: labelled horizontal bars (count · share). Click a bar to filter every chart. */
export function StatusBars({ rows, total }: { rows: StatusRow[]; total: number }) {
  const update = useUrlUpdate();
  const onClick = useCallback((p: ClickParams) => {
    const s = (p.data as { status?: Status } | undefined)?.status;
    if (!s) return;
    const cur = new URLSearchParams(window.location.search).getAll("status");
    if (cur.length === 1 && cur[0] === s) return;
    update((q) => setList(q, "status", [s]));
  }, [update]);
  const d = [...rows].reverse();                       // Lost at the bottom, Delivered on top
  const max = Math.max(1, ...d.map((r) => r.count));
  return (
    <Chart height={250} deps={rows} onClick={onClick} ariaLabel="Order status distribution"
      option={(t) => ({
        ...base(t),
        grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
        xAxis: { type: "value", max: Math.ceil(max * 1.35), ...axisCommon(t), axisLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, showMaxLabel: false } },
        yAxis: { type: "category", data: d.map((r) => LABEL[r.status]), ...axisCommon(t), splitLine: { show: false } },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const q = p as { name: string; value: number };
          return `${q.name}: ${comma(q.value)} orders`;
        } },
        series: [{
          type: "bar", barWidth: "55%", cursor: "pointer",
          data: d.map((r) => ({ value: r.count, status: r.status, itemStyle: { color: color(t, r.status), borderRadius: 4 } })),
          label: { show: true, position: "right", color: t.text2, fontSize: 12,
            formatter: (p: { value: unknown }) => `${comma(p.value as number)} · ${fixed((p.value as number) / Math.max(total, 1) * 100, 1)}%` },
          emphasis: { focus: "self", itemStyle: { shadowBlur: 12, shadowColor: "rgba(0,0,0,.25)" } },
        }],
      } as Option)} />
  );
}

export interface DayRow { day: number; orders: number; delivered: number; returned: number; ratio: number }

export function DailyOrders({ rows, avg }: { rows: DayRow[]; avg: number }) {
  return (
    <Chart height={250} deps={rows} ariaLabel="Daily order trend"
      option={(t) => ({
        ...base(t, { zoom: "x", yName: true }),
        xAxis: { type: "time", ...axisCommon(t), splitLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, hideOverlap: true, formatter: (v: number) => fmtDayMonth(v) } },
        yAxis: { type: "value", name: "Orders", nameLocation: "middle", nameGap: 34, ...axisCommon(t) },
        tooltip: { ...base(t).tooltip, trigger: "axis", axisPointer: { type: "shadow" },
          formatter: (ps: unknown) => {
            const p = (ps as { value: [number, number] }[])[0];
            return `${fmtWeekday(p.value[0])}<br/><b>${p.value[1]}</b> orders closed`;
          } },
        series: [{
          type: "bar", barMaxWidth: 18, data: rows.map((r) => [r.day, r.orders]),
          itemStyle: { color: t.series[0], borderRadius: [3, 3, 0, 0] },
          markLine: rows.length ? { symbol: "none", silent: true, lineStyle: { color: t.text3, width: 1, type: "solid" },
            label: { formatter: `avg ${fixed(avg, 1)}/day`, position: "insideStartTop", color: t.text2, fontSize: 11 },
            data: [{ yAxis: avg }] } : undefined,
        }],
      } as Option)} />
  );
}

export function DailyOutcomes({ rows, height = 290 }: { rows: DayRow[]; height?: number }) {
  return (
    <Chart height={height} deps={rows} ariaLabel="Daily delivered vs returned"
      option={(t) => ({
        ...base(t, { legend: true, zoom: "x", yName: true }),
        xAxis: { type: "time", ...axisCommon(t), splitLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, hideOverlap: true, formatter: (v: number) => fmtDayMonth(v) },
          axisPointer: { type: "line", lineStyle: { color: t.axis } } },
        yAxis: { type: "value", name: "Orders", nameLocation: "middle", nameGap: 30, ...axisCommon(t) },
        tooltip: { ...base(t).tooltip, trigger: "axis",
          formatter: (ps: unknown) => {
            const arr = ps as { value: [number, number]; seriesName: string; color: string }[];
            return `${fmtDt(arr[0].value[0], false)}<br/>` + arr.map((p) =>
              `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${p.color};margin-right:6px"></span>${p.seriesName}: <b>${p.value[1]}</b>`).join("<br/>");
          } },
        series: (["Delivery", "Return"] as Status[]).map((s) => ({
          type: "line", name: LABEL[s], smooth: 0.4, smoothMonotone: "x", showSymbol: false, symbolSize: 6,
          lineStyle: { width: 2, color: color(t, s) }, itemStyle: { color: color(t, s) },
          data: rows.map((r) => [r.day, s === "Delivery" ? r.delivered : r.returned]),
          emphasis: { focus: "series" },
        })),
      } as Option)} />
  );
}

export function ReturnRatio({ rows, avg }: { rows: DayRow[]; avg: number }) {
  return (
    <Chart height={290} deps={rows} ariaLabel="Daily return ratio"
      option={(t) => ({
        ...base(t, { zoom: "x" }),
        xAxis: { type: "time", ...axisCommon(t), splitLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, hideOverlap: true, formatter: (v: number) => fmtDayMonth(v) } },
        yAxis: { type: "value", min: 0, ...axisCommon(t), axisLabel: { color: t.text2, fontSize: 11, formatter: pct0 } },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const q = p as { data: { value: [number, number]; returned: number; orders: number } };
          return `${fmtDt(q.data.value[0], false)}<br/><b>${pct1(q.data.value[1])}</b> (${q.data.returned} of ${q.data.orders})`;
        } },
        series: [{
          type: "line", name: "Return ratio", symbolSize: 5, lineStyle: { width: 2, color: t.returned }, itemStyle: { color: t.returned },
          data: rows.map((r) => ({ value: [r.day, r.ratio], returned: r.returned, orders: r.orders })),
          markLine: Number.isFinite(avg) ? { symbol: "none", silent: true, lineStyle: { color: t.text3, width: 1, type: "solid" },
            label: { formatter: `daily average ${pct1(avg)}`, position: "insideStartTop", color: t.text2, fontSize: 11 },
            data: [{ yAxis: avg }] } : undefined,
        }],
      } as Option)} />
  );
}

export interface Matrix { pickup: string[]; delivery: string[]; z: number[][] }

/** Pickup city (rows) x delivery city (columns); empty routes recede, counts on the cells. */
export function RouteHeatmap({ m }: { m: Matrix }) {
  const cells: [number, number, number][] = [];
  let max = 1;
  m.z.forEach((row, i) => row.forEach((v, j) => { if (v > 0) { cells.push([j, i, v]); max = Math.max(max, v); } }));
  return (
    <Chart height={420} deps={m} ariaLabel="Pickup city vs delivery city"
      option={(t) => ({
        ...base(t),
        grid: { left: 30, right: 64, top: 32, bottom: 26, containLabel: true },
        xAxis: { type: "category", data: m.delivery, name: "Delivery city", nameLocation: "middle", nameGap: 66,
          ...axisCommon(t), axisLabel: { color: t.text2, fontSize: 11, rotate: 35, interval: 0 }, splitArea: { show: false } },
        yAxis: { type: "category", data: m.pickup, inverse: true, name: "Pickup city", nameLocation: "middle", nameGap: 92,
          ...axisCommon(t), axisLabel: { color: t.text2, fontSize: 11, interval: 0 } },
        visualMap: { min: 1, max, calculable: false, orient: "vertical", right: 0, top: "middle", itemHeight: 140, itemWidth: 10,
          inRange: { color: t.seq }, textStyle: { color: t.text2, fontSize: 11 }, text: ["Orders", ""] },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const q = p as { value: [number, number, number] };
          return `Pickup ${esc(m.pickup[q.value[1]])} → Delivery ${esc(m.delivery[q.value[0]])}<br/><b>${q.value[2]}</b> orders`;
        } },
        series: [{
          type: "heatmap", data: cells, itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 3 },
          label: { show: true, fontSize: 10, color: "#fff", textBorderColor: "rgba(0,0,0,.35)", textBorderWidth: 2 },
          emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,.35)" } },
        }],
      } as Option)} />
  );
}

export interface WeekRow { week: number; success: number; breach: number; orders: number }

export function WeeklyPerformance({ rows }: { rows: WeekRow[] }) {
  return (
    <Chart height={420} deps={rows} ariaLabel="Delivery performance trend"
      option={(t) => ({
        ...base(t, { legend: true, zoom: "x", xName: true }),
        xAxis: { type: "time", name: "Week starting (Monday)", nameLocation: "middle", nameGap: 30, ...axisCommon(t),
          splitLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, hideOverlap: true, formatter: (v: number) => fmtDayMonth(v) } },
        yAxis: { type: "value", min: 0, max: 1, ...axisCommon(t), axisLabel: { color: t.text2, fontSize: 11, formatter: pct0 } },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const q = p as { seriesName: string; data: { value: [number, number]; n: number } };
          return `${q.seriesName}<br/>Week of ${fmtDayMonth(q.data.value[0])}: <b>${pct1(q.data.value[1])}</b> (n=${q.data.n})`;
        } },
        series: ([["success", "Delivery success rate", t.series[0]], ["breach", "SLA breach rate", t.series[1]]] as const).map(([k, name, c]) => ({
          type: "line", name, symbolSize: 7, lineStyle: { width: 2, color: c }, itemStyle: { color: c },
          data: rows.map((r) => ({ value: [r.week, r[k]], n: r.orders })), emphasis: { focus: "series" },
        })),
      } as Option)} />
  );
}

// ---------------------------------------------------------------- ranked bars
export interface HBarRow { cat: string; value: number; text: string; dim?: boolean; key?: string }
type HoverKind = "orders" | "delivered" | "success";

/** Ranked horizontal bars; rows come ordered bottom to top. One colour; `dim` greys a row out. */
export function HBar({ rows, hover, pct = false, height = 380, clickParam, ariaLabel }:
  { rows: HBarRow[]; hover: HoverKind; pct?: boolean; height?: number; clickParam?: string; ariaLabel: string }) {
  const update = useUrlUpdate();
  const onClick = useCallback((p: ClickParams) => {
    const key = (p.data as { key?: string } | undefined)?.key;
    if (clickParam && key) update((q) => q.set(clickParam, key));
  }, [clickParam, update]);
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <Chart height={height} deps={rows} ariaLabel={ariaLabel} onClick={clickParam ? onClick : undefined}
      option={(t) => ({
        ...base(t),
        grid: { left: 8, right: 24, top: 30, bottom: 8, containLabel: true },
        xAxis: { type: "value", max: max * 1.3 || 1, ...axisCommon(t), axisLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, showMaxLabel: false, formatter: pct ? pct0 : undefined } },
        yAxis: { type: "category", data: rows.map((r) => r.cat), ...axisCommon(t), splitLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, width: 240, overflow: "truncate" } },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const q = p as { name: string; value: number };
          const v = hover === "success" ? `${pct1(q.value)} success` : hover === "delivered" ? `${q.value} delivered` : `${comma(q.value)} orders`;
          return `${esc(q.name)}: <b>${v}</b>`;
        } },
        series: [{
          type: "bar", barWidth: "60%", cursor: clickParam ? "pointer" : "default",
          data: rows.map((r) => ({ value: r.value, key: r.key ?? r.cat, itemStyle: { color: r.dim ? t.neutral : t.series[0], borderRadius: 4 } })),
          label: { show: true, position: "right", color: t.text2, fontSize: 11,
            formatter: (p: { dataIndex: number }) => rows[p.dataIndex].text },
          emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,.25)" } },
        }],
      } as Option)} />
  );
}

export interface GroupedSeries { name: string; values: number[]; status?: Status; pct?: boolean }

/** Grouped vertical bars (outcomes per city / per reason, or several rates per city on one % axis). */
export function GroupedBars({ cats, series, height = 430, pct = false, yTitle, ariaLabel }:
  { cats: string[]; series: GroupedSeries[]; height?: number; pct?: boolean; yTitle?: string; ariaLabel: string }) {
  return (
    <Chart height={height} deps={{ cats, series }} ariaLabel={ariaLabel}
      option={(t) => ({
        ...base(t, { legend: true, yName: !!yTitle }),
        xAxis: { type: "category", data: cats, ...axisCommon(t), splitLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, interval: 0, rotate: cats.length > 6 ? 30 : 0,
            ...(cats.length <= 6 ? { width: 110, overflow: "break" as const, lineHeight: 13 } : {}) } },
        yAxis: { type: "value", name: yTitle, nameLocation: "middle", nameGap: 34, ...axisCommon(t),
          axisLabel: { color: t.text2, fontSize: 11, formatter: pct ? pct0 : undefined } },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const q = p as { name: string; seriesName: string; value: number };
          return `${esc(q.name)}: <b>${pct ? pct1(q.value) : q.value}</b> ${pct ? `<br/>${q.seriesName}` : q.seriesName.toLowerCase()}`;
        } },
        series: series.map((s, i) => {
          const c = s.status ? color(t, s.status) : t.series[i];
          return { type: "bar", name: s.name, data: s.values, barGap: "6%", barCategoryGap: "22%",
            itemStyle: { color: c, borderRadius: [3, 3, 0, 0] }, emphasis: { focus: "series" } };
        }),
      } as Option)} />
  );
}

// ---------------------------------------------------------------- riders
export interface RiderPoint { id: number; name: string; area: string; x: number; y: number; orders: number; returned: number; flag: boolean }

export function RiderScatter({ points, xTitle, yTitle, yThreshold, xThreshold, flagName = "Q5 flagged", ariaLabel }:
  { points: RiderPoint[]; xTitle: string; yTitle: string; yThreshold?: number; xThreshold?: number; flagName?: string; ariaLabel: string }) {
  return (
    <Chart height={380} deps={points} ariaLabel={ariaLabel}
      option={(t) => {
        const lines: object[] = [];
        if (yThreshold !== undefined) lines.push({ yAxis: yThreshold, label: { formatter: `${Math.round(yThreshold * 100)}% return ratio`, position: "insideStartTop" } });
        if (xThreshold !== undefined) lines.push({ xAxis: xThreshold, label: { formatter: `${xThreshold} days`, position: "insideEndBottom" } });
        return {
          ...base(t, { legend: true, zoom: "xy", xName: true, yName: true }),
          xAxis: { type: "value", name: xTitle, nameLocation: "middle", nameGap: 26, scale: true, ...axisCommon(t) },
          yAxis: { type: "value", name: yTitle, nameLocation: "middle", nameGap: 40, min: 0, ...axisCommon(t),
            axisLabel: { color: t.text2, fontSize: 11, formatter: pct0 } },
          tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
            const d = (p as { data: { r: RiderPoint } }).data.r;
            return `<b>${esc(d.name)}</b> (ID ${d.id}) · ${esc(d.area)}<br/>${xTitle}: ${d.x}<br/>${yTitle}: ${pct1(d.y)}<br/>${d.returned} returned of ${d.orders} orders`;
          } },
          series: ([[false, "Other riders", t.series[0]], [true, flagName, t.series[1]]] as const).map(([f, name, c], i) => ({
            type: "scatter", name, symbolSize: 11,
            itemStyle: { color: c, borderColor: t.surface, borderWidth: 2, opacity: 0.92 },
            data: points.filter((p) => p.flag === f).map((p) => ({ value: [p.x, p.y], r: p })),
            emphasis: { scale: 1.4, focus: "series" },
            markLine: i === 0 && lines.length ? { symbol: "none", silent: true, data: lines,
              lineStyle: { color: t.text3, width: 1, type: "solid" }, label: { color: t.text2, fontSize: 11 } } : undefined,
          })),
        } as Option;
      }} />
  );
}

// ---------------------------------------------------------------- City Change
export interface BoxGroup { status: Status; stats: [number, number, number, number, number]; points: { id: number; v: number; j: number }[] }

/** Aging per final status: box (quartiles, 1.5 IQR whiskers) and every order as a dot; SLA lines. */
export function AgingBox({ groups }: { groups: BoxGroup[] }) {
  const cats = groups.map((g) => LABEL[g.status]);
  return (
    <Chart height={360} deps={groups} ariaLabel="Aging hours by final status"
      option={(t) => ({
        ...base(t, { zoom: false }),
        grid: { left: 34, right: 16, top: 32, bottom: 8, containLabel: true },
        xAxis: [
          { type: "category", data: cats, ...axisCommon(t), splitLine: { show: false } },
          { type: "value", min: -0.5, max: cats.length - 0.5, show: false },
        ],
        yAxis: { type: "value", name: "Aging hours (pickup → final outcome)", nameLocation: "middle", nameGap: 40, min: 0, ...axisCommon(t) },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const q = p as { seriesType: string; name: string; data: unknown };
          if (q.seriesType === "boxplot") {
            const v = (q.data as { value: number[] }).value;
            const s = v.length === 6 ? v.slice(1) : v;
            return `${q.name}<br/>max ${fixed(s[4], 1)} h<br/>Q3 ${fixed(s[3], 1)} h<br/>median ${fixed(s[2], 1)} h<br/>Q1 ${fixed(s[1], 1)} h<br/>min ${fixed(s[0], 1)} h`;
          }
          const d = q.data as { id: number; value: [number, number] };
          return `Order ${d.id}: <b>${fixed(d.value[1], 1)} h</b>`;
        } },
        series: [
          { type: "boxplot", data: groups.map((g) => ({ value: g.stats, itemStyle: { color: "transparent", borderColor: color(t, g.status), borderWidth: 1.5 } })),
            boxWidth: ["30%", "45%"],
            markLine: { symbol: "none", silent: true, lineStyle: { color: t.text3, width: 1, type: "solid" },
              label: { position: "insideStartTop", color: t.text2, fontSize: 11 },
              data: [{ yAxis: 24, label: { formatter: "24 h SLA" } }, { yAxis: 48, label: { formatter: "48 h SLA" } }] } },
          ...groups.map((g, gi) => ({
            type: "scatter" as const, xAxisIndex: 1, symbolSize: 5, itemStyle: { color: color(t, g.status), opacity: 0.85 },
            data: g.points.map((p) => ({ value: [gi + p.j, p.v], id: p.id })),
          })),
        ],
      } as Option)} />
  );
}

export interface LogPoint { t: number; status: string; description: string; city: string }

/** One order's log events over time (Order Analysis). */
export function Timeline({ logs }: { logs: LogPoint[] }) {
  const n = logs.length;
  const t0 = n ? logs[0].t : 0, t1 = n ? logs[n - 1].t : 0, span = Math.max(t1 - t0, 60_000);
  return (
    <Chart height={Math.max(260, 46 * n)} deps={logs} ariaLabel="Log timeline"
      option={(t) => ({
        ...base(t, { zoom: "x" }),
        grid: { left: 8, right: 24, top: 16, bottom: 8, containLabel: true },
        xAxis: { type: "time", min: t0 - span * 0.03, max: t1 + span * 0.35, ...axisCommon(t), splitLine: { show: false },
          axisLabel: { color: t.text2, fontSize: 11, hideOverlap: true, formatter: (v: number) => fmtDt(v).slice(0, 6) + fmtDt(v).slice(11) } },
        yAxis: { type: "value", show: false, min: -0.6, max: n - 0.4 },
        tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: unknown) => {
          const d = (p as { data: { l: LogPoint } }).data.l;
          return `${fmtDt(d.t)}<br/>${esc(d.description)}<br/>City: ${esc(d.city)}`;
        } },
        series: [{
          type: "line", symbolSize: 11, lineStyle: { color: t.axis, width: 2 },
          itemStyle: { color: t.series[0], borderColor: t.surface, borderWidth: 2 },
          data: logs.map((l, i) => ({ value: [l.t, n - 1 - i], l })),
          label: { show: true, position: "right", color: t.text, fontSize: 12, formatter: (p: { data: { l: LogPoint } }) => p.data.l.status },
        }],
      } as Option)} />
  );
}
