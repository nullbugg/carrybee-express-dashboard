import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Shell } from "@/components/shell";
import { THEME_SCRIPT } from "@/components/theme";
import { RevealObserver } from "@/components/reveal";
import { UrlStateProvider } from "@/components/url-state";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const mono = JetBrains_Mono({ variable: "--font-jb", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "CarryBee Express · Logistics Operations Analytics", template: "%s · CarryBee Express" },
  description: "Delivery operations analytics for CarryBee Express: outcomes, SLA compliance, cities, delivery men, "
    + "City Change cases and the SQL assessment. Read-only dashboard on a fictitious assessment dataset.",
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0b0f17" }, { color: "#f4f6fa" }],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" className={`${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <UrlStateProvider><Shell>{children}</Shell></UrlStateProvider>
        <RevealObserver />
      </body>
    </html>
  );
}
