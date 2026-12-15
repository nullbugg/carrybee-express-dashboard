"use client";
/** Order Analysis filters (views/order_analysis.py). Every value lives in the URL. */
import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { DateRange, Select } from "./controls";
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
      <div className="grid items-end gap-2.5 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.45fr_1.45fr_auto]">
        <Select label="Pickup city" placeholder="All" options={cityOpts} value={params.getAll("pc")} onChange={multi("pc")} />
        <Select label="Delivery city" placeholder="All" options={cityOpts} value={params.getAll("dc")} onChange={multi("dc")} />
        <DateRange label="Pickup date" ids={["oa-pf", "oa-pt"]} labels={["Pickup date from", "Pickup date to"]}
                   min={bounds.pmin} max={bounds.pmax} from={params.get("pfrom") ?? bounds.pmin} to={params.get("pto") ?? bounds.pmax}
                   onFrom={date("pfrom", bounds.pmin)} onTo={date("pto", bounds.pmax)} />
        <DateRange label="Delivery date" ids={["oa-df", "oa-dt"]} labels={["Delivery date from", "Delivery date to"]}
                   min={bounds.dmin} max={bounds.dmax} from={params.get("dfrom") ?? bounds.dmin} to={params.get("dto") ?? bounds.dmax}
                   onFrom={date("dfrom", bounds.dmin)} onTo={date("dto", bounds.dmax)} />
        <button type="button" className="cb-btn" onClick={() => { setOid(""); update((p) => { for (const k of KEYS) p.delete(k); }); }}>
          <RotateCcw aria-hidden /> Reset
        </button>
      </div>
    </div>
  );
}
