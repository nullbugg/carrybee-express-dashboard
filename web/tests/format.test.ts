/** Number formatting must read exactly as the Python app's f-strings (round half to even on the exact value). */
import { describe, expect, it } from "vitest";
import cases from "./reference/format.json";
import { comma, fixed, fmtDt, fmtHours, fmtInt, fmtPct } from "@/lib/core/format";
import { parseTs } from "@/lib/core/time";

describe("Python-compatible number formatting", () => {
  it(`matches Python format() on ${cases.length} cases`, () => {
    for (const [v, d, py, pyComma] of cases as [number, number, string, string][]) {
      expect(fixed(v, d), `${v} .${d}f`).toBe(py);
      expect(comma(v, d), `${v} ,.${d}f`).toBe(pyComma);
    }
  });
  it("dashboard formats", () => {
    expect(fmtPct(0.675714)).toBe("67.6%");
    expect(fmtPct(Number.NaN)).toBe("–");
    expect(fmtPct(0.0625)).toBe("6.2%");          // Python: '6.2%' (tie to even), JS toFixed would give 6.3
    expect(fmtInt(1234)).toBe("1,234");
    expect(fmtHours(38.8333)).toBe("38.8 h");
    expect(fmtDt(parseTs("2026-04-21 05:16:38"))).toBe("21 Apr 2026 05:16");
  });
});
