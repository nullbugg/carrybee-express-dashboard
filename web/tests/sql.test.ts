/**
 * data/sql_results.json (the six assessment queries and the Data Quality checks, run on PGlite by
 * scripts/run_sql.ts) against the results the ORIGINAL app got from Neon PostgreSQL
 * (tests/reference/sql.json and quality.json, written by scripts/export_reference.py).
 * Also: the SQL shown in the app is byte-identical to the repository's sql/ and database/ files.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import results from "@/data/sql_results.json";
import refSql from "./reference/sql.json";
import refQuality from "./reference/quality.json";

type Cell = string | number | boolean | null;
interface Result { columns: string[]; rows: Cell[][] }
interface Part { key: string; title: string; sql: string; result: Result }
const questions = results.questions as unknown as Record<string, { parts: Part[] }>;

function sameCell(a: Cell, b: Cell, path: string) {
  if (typeof a === "number" && typeof b === "number") {
    expect(Math.abs(a - b), `${path}: ${a} vs ${b}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)));
  } else {
    expect(a, path).toEqual(b);
  }
}

function sameResult(a: Result, b: Result, path: string) {
  expect(a.columns, `${path} columns`).toEqual(b.columns);
  expect(a.rows.length, `${path} rows`).toBe(b.rows.length);
  a.rows.forEach((r, i) => r.forEach((c, j) => sameCell(c, b.rows[i][j], `${path}[${i}].${a.columns[j]}`)));
}

describe("SQL Assessment results (PGlite) = original results (Neon)", () => {
  for (const [qid, parts] of Object.entries(refSql as Record<string, Record<string, Result>>)) {
    for (const [key, expected] of Object.entries(parts)) {
      it(`${qid} ${key}`, () => {
        const part = questions[qid].parts.find((p) => p.key === key);
        expect(part, `${qid} ${key} missing`).toBeDefined();
        sameResult(part!.result, expected, `${qid}.${key}`);
      });
    }
  }
});

describe("Data Quality results (PGlite) = original results (Neon)", () => {
  const toResult = (rows: Record<string, Cell>[]): Result =>
    ({ columns: Object.keys(rows[0]), rows: rows.map((r) => Object.values(r)) });
  it("integrity checks", () => {
    // The original adds a computed "result" column (PASS/NOTE/FAIL) in Python; the app does the same.
    const ref = (refQuality.checks as Record<string, Cell>[]).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "result")));
    sameResult(results.quality.checks as Result, toResult(ref), "checks");
  });
  it("missing values", () => sameResult(results.quality.missing as Result, toResult(refQuality.missing as Record<string, Cell>[]), "missing"));
  it("duplicates", () => sameResult(results.quality.duplicates as Result, toResult(refQuality.duplicates as Record<string, Cell>[]), "duplicates"));
});

describe("SQL text shown in the app", () => {
  const root = join(__dirname, "..", "..");
  for (const f of ["q1_delivery_sla.sql", "q2_multiple_orders.sql", "q3_city_mismatch.sql", "q4_top_delivery_men.sql",
    "q5_rider_tenure_return.sql", "q6_city_change.sql"]) {
    it(`${f} is identical to sql/${f}`, () => {
      expect(readFileSync(join(__dirname, "..", "data", "sql", f), "utf8")).toBe(readFileSync(join(root, "sql", f), "utf8"));
    });
  }
  for (const f of ["validation.sql", "schema.sql"]) {
    it(`${f} is identical to database/${f}`, () => {
      expect(readFileSync(join(__dirname, "..", "data", "sql", f), "utf8")).toBe(readFileSync(join(root, "database", f), "utf8"));
    });
  }
});

import interp from "./reference/interpretations.json";
import { QUESTIONS, resultMap, type QuestionResult } from "@/lib/core/sql";

describe("SQL interpretations read exactly as the original app's", () => {
  for (const q of QUESTIONS) {
    it(q.qid, () => {
      const r = resultMap((results.questions as unknown as Record<string, QuestionResult>)[q.qid]);
      expect(q.interpret(r)).toEqual((interp as Record<string, string[]>)[q.qid]);
    });
  }
});
