"use client";
/** Order Analysis filters (views/order_analysis.py). Every value lives in the URL. */
import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Select } from "./controls";
import { setList, useUrlState } from "./url-state";

type Opt = { value: string; label: string };
interface Props {
  customers: Opt[]; riders: Opt[]; statuses: string[]; cities: string[];
  bounds: { pmin: string; pmax: string; dmin: string; dmax: string };
}
const KEYS = ["oid", "cust", "rider", "ostatus", "pc", "dc", "pfrom", "pto", "dfrom", "dto", "order"];

export function OrderFilters({ customers, riders, statuses, cities, bounds }: Props) {
  const { params, update } = useUrlState();
  const urlOid = params.get("oid") ?? "";
  const [oid, setOid] = useState(urlOid);
  const [seenOid, setSeenOid] = useState(urlOid);
  if (urlOid !== seenOid) { setSeenOid(urlOid); setOid(urlOid); }   // Reset / back button
  // Typing filters after a short pause (the Streamlit text input applied on Enter / blur).
  useEffect(() => {
    if ((params.get("oid") ?? "") === oid) return;
    const h = setTimeout(() => update((p) => { if (oid.trim()) p.set("oid", oid.trim()); else p.delete("oid"); p.delete("order"); }, { replace: true }), 350);
    return () => clearTimeout(h);
  }, [oid, params, update]);
  const multi = (key: string) => (v: string[]) => update((p) => { setList(p, key, v); p.delete("order"); });
  const date = (key: string, edge: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    update((p) => { if (!e.target.value || e.target.value === edge) p.delete(key); else p.set(key, e.target.value); p.delete("order"); });
  const cityOpts = cities.map((c) => ({ value: c, label: c }));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="grid gap-2.5 md:grid-cols-[1fr_1.4fr_1.4fr_1.2fr]">
        <div>
          <label className="cb-label" htmlFor="oa-oid">Order ID</label>
          <input id="oa-oid" className="cb-input" placeholder="e.g. 4000123" value={oid} inputMode="numeric"
                 onChange={(e) => setOid(e.target.value)} />
        </div>
        <Select label="Customer" placeholder="All customers" options={customers} value={params.getAll("cust")} onChange={multi("cust")} />
        <Select label="Delivery man" placeholder="All delivery men" options={riders} value={params.getAll("rider")} onChange={multi("rider")} />
        <Select label="Order status" placeholder="All statuses" options={statuses.map((s) => ({ value: s, label: s }))}
                value={params.getAll("ostatus")} onChange={multi("ostatus")} />
      </div>
      <div className="grid items-end gap-2.5 md:grid-cols-[1.2fr_1.2fr_0.65fr_0.65fr_0.65fr_0.65fr_auto]">
        <Select label="Pickup city" placeholder="All" options={cityOpts} value={params.getAll("pc")} onChange={multi("pc")} />
        <Select label="Delivery city" placeholder="All" options={cityOpts} value={params.getAll("dc")} onChange={multi("dc")} />
        <div><label className="cb-label" htmlFor="oa-pf">Pickup date from</label>
          <input id="oa-pf" className="cb-input" type="date" min={bounds.pmin} max={bounds.pmax}
                 value={params.get("pfrom") ?? bounds.pmin} onChange={date("pfrom", bounds.pmin)} /></div>
        <div><label className="cb-label" htmlFor="oa-pt">to</label>
          <input id="oa-pt" className="cb-input" type="date" min={bounds.pmin} max={bounds.pmax}
                 value={params.get("pto") ?? bounds.pmax} onChange={date("pto", bounds.pmax)} /></div>
        <div><label className="cb-label" htmlFor="oa-df">Delivery date from</label>
          <input id="oa-df" className="cb-input" type="date" min={bounds.dmin} max={bounds.dmax}
                 value={params.get("dfrom") ?? bounds.dmin} onChange={date("dfrom", bounds.dmin)} /></div>
        <div><label className="cb-label" htmlFor="oa-dt">to</label>
          <input id="oa-dt" className="cb-input" type="date" min={bounds.dmin} max={bounds.dmax}
                 value={params.get("dto") ?? bounds.dmax} onChange={date("dto", bounds.dmax)} /></div>
        <button type="button" className="cb-btn" onClick={() => { setOid(""); update((p) => { for (const k of KEYS) p.delete(k); }); }}>
          <RotateCcw aria-hidden /> Reset
        </button>
      </div>
    </div>
  );
}
