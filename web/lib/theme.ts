/** Chart colour tokens per theme (utils/theme.py TOKENS of the original app; CSS has the same values). */
export type Theme = "dark" | "light";

export interface ChartTokens {
  text: string; text2: string; text3: string; grid: string; axis: string; surface: string; border: string;
  series: string[]; delivered: string; returned: string; lost: string; neutral: string; seq: string[];
  accent: string;
}

export const TOKENS: Record<Theme, ChartTokens> = {
  dark: {
    text: "#e8ecf3", text2: "#9aa4b5", text3: "#6b7486", grid: "#262d3b", axis: "#3a4354", surface: "#161b26",
    border: "rgba(255,255,255,0.14)", accent: "#f5a524",
    series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
    delivered: "#338ced", returned: "#e76624", lost: "#00a888", neutral: "#4a5366",
    seq: ["#0e3d7e", "#1757ac", "#2370cd", "#338ced", "#6aabf1", "#9dc8f7"],
  },
  light: {
    text: "#0f172a", text2: "#5b6576", text3: "#8a93a3", grid: "#e8ebf0", axis: "#c5cbd6", surface: "#ffffff",
    border: "rgba(15,23,42,0.16)", accent: "#b87500",
    series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
    delivered: "#257de0", returned: "#f47230", lost: "#00b894", neutral: "#c3c9d4",
    seq: ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#0f4a96"],
  },
};

export const STATUS_COLOR_VAR = { Delivery: "var(--cb-delivered)", Return: "var(--cb-returned)", Lost: "var(--cb-lost)" } as const;

export function statusColor(t: ChartTokens, s: "Delivery" | "Return" | "Lost"): string {
  return s === "Delivery" ? t.delivered : s === "Return" ? t.returned : t.lost;
}
