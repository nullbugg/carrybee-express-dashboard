"use client";
/** Sidebar navigation (seven pages), theme switch, data source status and the mobile menu. */
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import {
  ArrowLeftRight, Bike, Building2, Database, LayoutDashboard, Menu, Moon, PanelLeftClose, PanelLeftOpen, ReceiptText,
  ShieldCheck, Sun, X,
} from "lucide-react";
import { setTheme, useTheme } from "./theme";

export const PAGES = [
  { href: "/", title: "Overview", icon: LayoutDashboard, filters: true },
  { href: "/city-performance", title: "City Performance", icon: Building2, filters: true },
  { href: "/delivery-men", title: "Delivery Man Performance", icon: Bike, filters: true },
  { href: "/orders", title: "Order Analysis", icon: ReceiptText, filters: false },
  { href: "/city-change", title: "City Change Analysis", icon: ArrowLeftRight, filters: true },
  { href: "/sql-assessment", title: "SQL Assessment", icon: Database, filters: false },
  { href: "/data-quality", title: "Data Quality / About", icon: ShieldCheck, filters: false },
] as const;

/** Global filter keys carried from page to page (the Streamlit app kept them in session state). */
const CARRY = ["from", "to", "city", "status"];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const sp = useSearchParams();
  const carry = new URLSearchParams();
  for (const k of CARRY) for (const v of sp.getAll(k)) carry.append(k, v);
  const qs = carry.toString();
  return (
    <nav className="cb-nav" aria-label="Dashboard pages">
      {PAGES.map((p) => {
        const Icon = p.icon;
        const active = p.href === "/" ? path === "/" : path.startsWith(p.href);
        return (
          <Link key={p.href} href={qs ? `${p.href}?${qs}` : p.href} aria-current={active ? "page" : undefined}
                onClick={onNavigate} prefetch title={p.title}>
            <Icon aria-hidden /> <span>{p.title}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function StaticLinks() {
  return (
    <nav className="cb-nav" aria-label="Dashboard pages">
      {PAGES.map((p) => {
        const Icon = p.icon;
        return <Link key={p.href} href={p.href} title={p.title}><Icon aria-hidden /> <span>{p.title}</span></Link>;
      })}
    </nav>
  );
}

// Sidebar collapsed (icons only) on desktop; remembered per browser, restored before first paint.
function readCollapsed() { return document.documentElement.getAttribute("data-sidebar") === "collapsed"; }
function subscribeCollapsed(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => mo.disconnect();
}
function setCollapsed(v: boolean) {
  const d = document.documentElement;
  if (v) d.setAttribute("data-sidebar", "collapsed"); else d.removeAttribute("data-sidebar");
  try { localStorage.setItem("cb-sidebar", v ? "collapsed" : "open"); } catch { /* storage blocked */ }
}

function ThemeSwitch() {
  const theme = useTheme();
  return (
    <>
    <button type="button" className="cb-theme-icon" title={theme === "dark" ? "Switch to Light" : "Switch to Dark"}
            aria-label={theme === "dark" ? "Switch to Light theme" : "Switch to Dark theme"}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
      {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </button>
    <div className="cb-seg-switch" role="group" aria-label="Theme">
      <button type="button" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}><Moon aria-hidden /> Dark</button>
      <button type="button" aria-pressed={theme === "light"} onClick={() => setTheme("light")}><Sun aria-hidden /> Light</button>
    </div>
    </>
  );
}

function Logo({ height = 40 }: { height?: number }) {
  const theme = useTheme();
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={theme === "light" ? "/logo_light.svg" : "/logo_dark.svg"} alt="CarryBee Express" style={{ height }} />;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  const path = usePathname();
  const [shownPath, setShownPath] = useState(path);
  if (path !== shownPath) { setShownPath(path); setOpen(false); }   // navigating closes the mobile menu
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="cb-shell">
      <header className="cb-topbar">
        <Logo height={30} />
        <button type="button" className="cb-btn cb-btn-sm" aria-label="Open navigation" aria-expanded={open}
                onClick={() => setOpen(true)}><Menu aria-hidden /></button>
      </header>
      {open && <div className="cb-sx-backdrop" style={{ zIndex: 39 }} onClick={() => setOpen(false)} aria-hidden />}
      <aside className="cb-sidebar" data-open={open ? "" : undefined} aria-label="Sidebar">
        <div className="cb-brand">
          <span className="cb-logo-full"><Logo /></span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="cb-logo-mark" src="/logo_mark.svg" alt="CarryBee Express" />
          {open ? (
            <button type="button" className="cb-side-toggle" aria-label="Close navigation" title="Close menu"
                    onClick={() => setOpen(false)}><X aria-hidden /></button>
          ) : (
            <button type="button" className="cb-side-toggle cb-desktop-only" aria-expanded={!collapsed}
                    aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                    onClick={() => setCollapsed(!collapsed)}>
              {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
            </button>
          )}
        </div>
        <Suspense fallback={<StaticLinks />}><NavLinks onNavigate={() => setOpen(false)} /></Suspense>
        <div className="cb-side-theme">
          <div className="cb-side-label">Theme</div>
          <ThemeSwitch />
        </div>
      </aside>
      <main className="cb-main" id="main"><div className="cb-container">{children}</div></main>
    </div>
  );
}
