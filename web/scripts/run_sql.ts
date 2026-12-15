/**
 * Run the six assessment queries and the Data Quality checks on PostgreSQL itself, without a
 * database server: PGlite is PostgreSQL compiled to WebAssembly and runs in this process.
 *
 *     npm run data:sql        (writes data/sql_results.json)
 *
 * 1. Creates the original schema and views (data/sql/schema.sql, copied from database/schema.sql).
 * 2. Loads the JSON datasets 1:1 (the same rows the Streamlit app imported from the Excel files).
 * 3. Runs every "-- @part:" statement of data/sql/q1..q6*.sql exactly as written, and
 *    data/sql/validation.sql plus the missing-value and duplicate queries of services/quality_service.py.
 * The SQL Assessment and Data Quality pages show these results next to the query text; nothing is
 * typed in by hand. tests/sql.test.ts compares them with the results the original app got from Neon.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

process.env.TZ = "UTC";
const ROOT = join(__dirname, "..");
const DATA = join(ROOT, "data");
const TABLES = ["customers", "delivery_men", "orders", "order_logs"] as const;
const COLUMNS: Record<(typeof TABLES)[number], string[]> = {
  customers: ["id", "name", "address"],
  delivery_men: ["id", "name", "working_area", "joining_date"],
  orders: ["order_id", "order_status", "customer_id", "delivery_man_id", "pickup_city", "delivery_city",
    "order_pickup_date", "order_delivery_date"],
  order_logs: ["id", "order_id", "current_status", "description", "city", "log_creation_time", "log_update_time"],
};
const PRIMARY_KEYS = { customers: "id", delivery_men: "id", orders: "order_id", order_logs: "id" } as const;
const QUESTIONS = [
  ["Q1", "q1_delivery_sla.sql"], ["Q2", "q2_multiple_orders.sql"], ["Q3", "q3_city_mismatch.sql"],
  ["Q4", "q4_top_delivery_men.sql"], ["Q5", "q5_rider_tenure_return.sql"], ["Q6", "q6_city_change.sql"],
] as const;
const PART = /^--\s*@part:\s*(\w+)\s*\|\s*(.+?)\s*$/gm;

type Cell = string | number | boolean | null;
interface Result { columns: string[]; rows: Cell[][] }

function pad(n: number) { return String(n).padStart(2, "0"); }

/** Same text as the Python export: dates "YYYY-MM-DD", timestamps "YYYY-MM-DD HH:MM:SS", numerics as numbers. */
function cell(v: unknown, typeId: number): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    const d = `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
    return typeId === 1082 ? d : `${d} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`;
  }
  if (typeof v === "bigint") return Number(v);
  if (typeId === 1700 && typeof v === "string") return Number(v);         // numeric
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") return v;
  return String(v);
}

async function run(db: PGlite, sql: string): Promise<Result> {
  const r = await db.query<Record<string, unknown>>(sql, [], { rowMode: "object" });
  const columns = r.fields.map((f) => f.name);
  return { columns, rows: r.rows.map((row) => r.fields.map((f) => cell(row[f.name], f.dataTypeID))) };
}

function parseSqlFile(text: string) {
  const matches = [...text.matchAll(PART)];
  const header = (matches.length ? text.slice(0, matches[0].index) : text).trim();
  const parts = matches.map((m, i) => {
    const end = i + 1 < matches.length ? matches[i + 1].index! : text.length;
    return { key: m[1], title: m[2], sql: text.slice(m.index! + m[0].length, end).trim() };
  });
  return { header, parts };
}

function stripComments(sql: string) {
  return sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
}

async function main() {
  const db = new PGlite();
  const version = (await db.query<{ v: string }>("SELECT split_part(version(), ',', 1) AS v")).rows[0].v;
  await db.exec(readFileSync(join(DATA, "sql", "schema.sql"), "utf8"));
  for (const t of TABLES) {
    const table = JSON.parse(readFileSync(join(DATA, `${t}.json`), "utf8")) as { columns: string[]; rows: unknown[][] };
    if (table.columns.join() !== COLUMNS[t].join()) throw new Error(`${t}: unexpected columns`);
    const records = table.rows.map((r) => Object.fromEntries(table.columns.map((c, i) => [c, r[i]])));
    // One statement per table: the rows travel as one JSON parameter (no string building).
    await db.query(`INSERT INTO ${t} (${COLUMNS[t].join(", ")})
                    SELECT ${COLUMNS[t].join(", ")} FROM json_populate_recordset(NULL::${t}, $1::json)`,
                   [JSON.stringify(records)]);
    const n = (await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${t}`)).rows[0].n;
    if (n !== table.rows.length) throw new Error(`${t}: loaded ${n} of ${table.rows.length} rows`);
  }

  const questions: Record<string, unknown> = {};
  for (const [qid, file] of QUESTIONS) {
    const { header, parts } = parseSqlFile(readFileSync(join(DATA, "sql", file), "utf8"));
    const out = [];
    for (const p of parts) out.push({ ...p, result: await run(db, p.sql) });
    questions[qid] = { file, header, parts: out };
  }

  const validation = readFileSync(join(DATA, "sql", "validation.sql"), "utf8");
  const checks = await run(db, stripComments(validation));
  // services/quality_service.py, the same generated SQL.
  const missingSql = TABLES.flatMap((t) => COLUMNS[t].map((c) =>
    `SELECT '${t}' AS table_name, '${c}' AS column_name, ` +
    `COUNT(*) FILTER (WHERE ${c} IS NULL OR btrim(${c}::text) = '') AS missing FROM ${t}`)).join(" UNION ALL ");
  const dupSql = TABLES.map((t) => {
    const pk = PRIMARY_KEYS[t], nonPk = COLUMNS[t].filter((c) => c !== pk).join(", ");
    return `SELECT '${t}' AS table_name, (SELECT COUNT(*) - COUNT(DISTINCT ${pk}) FROM ${t}) AS duplicate_primary_keys, ` +
      `(SELECT COALESCE(SUM(n - 1), 0) FROM (SELECT COUNT(*) AS n FROM ${t} GROUP BY ${nonPk} ` +
      `HAVING COUNT(*) > 1) d) AS duplicate_rows_excluding_key`;
  }).join(" UNION ALL ");
  const counts = await run(db, TABLES.map((t) => `SELECT '${t}' AS table_name, COUNT(*) AS rows FROM ${t}`).join(" UNION ALL "));

  const out = {
    engine: version,
    questions,
    quality: {
      validation_sql: validation, checks, missing: await run(db, missingSql), duplicates: await run(db, dupSql), counts,
    },
  };
  writeFileSync(join(DATA, "sql_results.json"), JSON.stringify(out));
  await db.close();
  console.log(`${version}: ${QUESTIONS.length} questions, ${checks.rows.length} integrity checks -> data/sql_results.json`);
}

main().catch((e) => { console.error(e); process.exit(1); });
