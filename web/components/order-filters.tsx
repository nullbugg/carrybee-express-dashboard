"use client";
/** Order Analysis filters (views/order_analysis.py). Every value lives in the URL. */
import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { DateField, Select } from "./controls";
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
  const date = (key: string, edge: string) => (v: string) =>
    update((p) => { if (!v || v === edge) p.delete(key); else p.set(key, v); p.delete("order"); });
  const cityOpts = cities.map((c) => ({ value: c, label: c }));
  const pf = params.get("pfrom") ?? bounds.pmin, pt = params.get("pto") ?? bounds.pmax;
  const df = params.get("dfrom") ?? bounds.dmin, dt = params.get("dto") ?? bounds.dmax;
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
      <div className="grid items-end gap-2.5 md:grid-cols-4 xl:grid-cols-[0.75fr_0.75fr_1fr_1fr_1fr_1fr_auto]">
        <Select label="Pickup city" placeholder="All" options={cityOpts} value={params.getAll("pc")} onChange={multi("pc")} />
        <Select label="Delivery city" placeholder="All" options={cityOpts} value={params.getAll("dc")} onChange={multi("dc")} />
        <DateField id="oa-pf" label="Pickup from" value={pf} min={bounds.pmin} max={pt} rangeFrom={pf} rangeTo={pt}
                   edge={bounds.pmin} edgeLabel="Earliest date" onChange={date("pfrom", bounds.pmin)} />
        <DateField id="oa-pt" label="Pickup to" value={pt} min={pf} max={bounds.pmax} rangeFrom={pf} rangeTo={pt}
                   edge={bounds.pmax} edgeLabel="Latest date" onChange={date("pto", bounds.pmax)} />
        <DateField id="oa-df" label="Delivery from" value={df} min={bounds.dmin} max={dt} rangeFrom={df} rangeTo={dt}
                   edge={bounds.dmin} edgeLabel="Earliest date" onChange={date("dfrom", bounds.dmin)} />
        <DateField id="oa-dt" label="Delivery to" value={dt} min={df} max={bounds.dmax} rangeFrom={df} rangeTo={dt}
                   edge={bounds.dmax} edgeLabel="Latest date" onChange={date("dto", bounds.dmax)} />
        <button type="button" className="cb-btn" onClick={() => { setOid(""); update((p) => { for (const k of KEYS) p.delete(k); }); }}>
          <RotateCcw aria-hidden /> Reset
        </button>
      </div>
    </div>
  );
}
