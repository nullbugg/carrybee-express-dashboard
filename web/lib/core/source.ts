/**
 * The datasets, built once per server instance from the JSON files in data/ (converted from the
 * source Excel files by scripts/convert_excel.py). Pure module: pages read it through lib/data.ts
 * (server-only), tests import it directly.
 */
import customers from "../../data/customers.json";
import deliveryMen from "../../data/delivery_men.json";
import orderLogs from "../../data/order_logs.json";
import orders from "../../data/orders.json";
import meta from "../../data/meta.json";
import { buildDataset, type Dataset, type Table } from "./dataset";

let cached: Dataset | null = null;

export function dataset(): Dataset {
  if (!cached) {
    cached = buildDataset({
      customers: customers as Table, delivery_men: deliveryMen as Table,
      orders: orders as Table, order_logs: orderLogs as Table,
    });
  }
  return cached;
}

export const sourceMeta = meta as {
  source: Record<string, { file: string; sha256: string }>;
  rows: Record<string, number>;
};
