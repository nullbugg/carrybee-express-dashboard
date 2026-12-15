"""Browser check of the Next.js dashboard (production build), both themes, desktop and phone:

    npm run build && npx next start -p 3200        (in web/)
    PYTHONUTF8=1 python web/tests/e2e_web.py http://localhost:3200 [screenshot dir]

Every page loads without console errors; KPI tiles under URL filters equal the ORIGINAL app's results
(tests/reference/scenarios.json); filters typed in the UI update the page and carry to other pages;
chart click-to-filter works; every graph section has an expand button that opens the whole section as
a centred panel (x, Esc, backdrop close it; layout restored; focus returned); theme switch persists;
table row selection and CSV export work; phone layout has no horizontal overflow. Exit 1 on failure.
"""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://localhost:3200"
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
REF = json.loads((Path(__file__).parent / "reference" / "scenarios.json").read_text(encoding="utf-8"))
PAGES = ["/", "/city-performance", "/delivery-men", "/orders", "/city-change", "/sql-assessment", "/data-quality"]
# Graphs: charts, segmented bars, meters (not the small bars inside table cells or KPI tiles).
GRAPH = ".cb-chart, .cb-seg, .cb-rate-row .cb-meter"
fails, checks = [], 0


def ok(cond, msg):
    global checks
    checks += 1
    if not cond:
        fails.append(msg)
        print("  FAIL", msg)
    return cond


def settle(pg, t=1.2):
    pg.wait_for_load_state("networkidle")
    time.sleep(t)


def tiles(pg):
    return pg.evaluate("() => Object.fromEntries([...document.querySelectorAll('.cb-kpi')].map(k => "
                       "[k.querySelector('.cb-kpi-label').textContent.trim(), k.querySelector('.cb-kpi-value span')?.getAttribute('aria-label') || k.querySelector('.cb-kpi-value').textContent.trim()]))")


def pct(v):
    from decimal import Decimal  # noqa: F401 (Python's own format is the reference)
    return "–" if v is None else f"{v * 100:.1f}%"


def check_pages(pg, theme, errs):
    for path in PAGES:
        pg.goto(f"{BASE}{path}?theme={theme}")
        settle(pg, 2.2)
        name = path.strip("/") or "overview"
        info = pg.evaluate("""(G) => ({ theme: document.documentElement.dataset.theme,
          graphSections: [...document.querySelectorAll('.cb-card')].filter(c => c.querySelector(G) && c.offsetParent !== null && !c.closest('[hidden]')).length,
          buttons: [...document.querySelectorAll('.cb-sxbtn')].filter(b => b.offsetParent !== null).length,
          charts: document.querySelectorAll('.cb-chart canvas').length,
          overflow: document.documentElement.scrollWidth > innerWidth + 1, title: document.title })""", GRAPH)
        ok(info["theme"] == theme, f"[{theme}] {name}: theme is {info['theme']}")
        ok(info["buttons"] == info["graphSections"] and info["buttons"] > 0,
           f"[{theme}] {name}: {info['graphSections']} graph sections but {info['buttons']} expand buttons")
        ok(not info["overflow"], f"[{theme}] {name}: horizontal overflow")
        print(f"[{theme}] {name}: {info['graphSections']} graph sections, {info['charts']} charts")
        if SHOTS:
            pg.screenshot(path=str(SHOTS / f"{theme}_{name}.png"), full_page=True)
    e = errs[:]
    errs.clear()
    ok(not e, f"[{theme}] console errors: {e[:3]}")


def check_kpis(pg):
    """URL filters -> KPI tiles equal the original app's numbers for the same filter."""
    for name, q in (("all", ""), ("cities", "city=Dhaka&city=Gazipur"), ("returns", "status=Return"),
                    ("dates", "from=2026-03-15&to=2026-04-05"),
                    ("mixed", "from=2026-03-20&to=2026-04-21&city=Sylhet&city=Khulna&city=Feni&status=Delivery&status=Lost")):
        k = REF[name]["kpis"]
        pg.goto(f"{BASE}/?{q}")
        settle(pg, 1.8)
        t = tiles(pg)
        want = {"Total Orders": f"{k['total_orders']:,}", "Delivered Orders": f"{k['delivered']:,}",
                "Delivery Success Rate": pct(k["success_rate"]), "Returned Orders": f"{k['returned']:,}",
                "Return Rate": pct(k["return_rate"]), "Lost Orders": f"{k['lost']:,}",
                "SLA Breach Count": f"{k['sla_breaches']:,}", "SLA Breach Rate": pct(k["sla_breach_rate"])}
        got = {key: t.get(key) for key in want}
        ok(got == want, f"KPIs '{name}': {got} != {want}")
        print(f"  KPIs '{name}': {'ok' if got == want else 'DIFF'} ({got['Total Orders']} orders)")


def check_filters_and_nav(pg):
    pg.goto(f"{BASE}/")
    settle(pg)
    pg.locator(".cb-filterbar").get_by_role("button", name="Delivery city").click()
    pg.get_by_role("option", name="Dhaka").click()
    pg.keyboard.press("Escape")
    pg.wait_for_url("**city=Dhaka**", timeout=15000)
    settle(pg)
    cap = pg.locator(".cb-caption").inner_text()
    n = len([o for o in REF["all"]["orders"]])
    ok("Dhaka" in cap and f"of {n}" in cap, f"city filter caption: {cap!r}")
    pg.get_by_role("link", name="City Change Analysis").click()
    pg.wait_for_url("**/city-change**city=Dhaka**", timeout=15000)
    ok(True, "")
    print("  filter carried to City Change:", pg.url.split("?", 1)[1])
    pg.get_by_role("button", name="Reset").first.click()
    pg.wait_for_url(lambda u: "city=" not in u, timeout=15000)
    ok("city=" not in pg.url, "reset did not clear the filter")


def check_chart_click(pg):
    pg.goto(f"{BASE}/")
    settle(pg, 2.5)
    c = pg.locator(".cb-card:has(.cb-card-title:text-is('Order status distribution')) .cb-chart")
    c.scroll_into_view_if_needed()
    time.sleep(0.6)
    # Pixel of the middle of the Returned bar (category 1 of Lost / Returned / Delivered), from the chart itself.
    x, y = c.evaluate("""el => { const box = el.querySelector('[role=img]'), ch = box.__chart, r = box.getBoundingClientRect();
        const n = ch.getOption().series[0].data[1].value, p = ch.convertToPixel({ seriesIndex: 0 }, [n / 2, 1]);
        return [r.x + p[0], r.y + p[1]]; }""")
    pg.mouse.click(x, y)
    try:
        pg.wait_for_url("**status=Return**", timeout=8000)
        clicked = True
    except Exception:
        clicked = False
    ok(clicked, f"status bar click did not filter (url {pg.url})")
    settle(pg)
    ok(tiles(pg).get("Total Orders") == f"{REF['returns']['kpis']['total_orders']:,}", "status filter KPIs")
    print("  chart click-to-filter:", pg.url.split("?", 1)[-1])


def check_expand(pg, theme):
    pg.goto(f"{BASE}/?theme={theme}")
    settle(pg, 2.5)
    for i, how in enumerate(["x", "esc", "backdrop"]):
        pg.locator(".cb-card:has(> .cb-sxbtn)").nth(i + 1).evaluate("c => c.setAttribute('data-test-card', '1')")
        card = pg.locator("[data-test-card]")          # stays the same element while open (its button is removed)
        card.scroll_into_view_if_needed()
        time.sleep(0.4)
        # Sections reveal (animate in) as they scroll into view: measure once those animations are done.
        pg.wait_for_function("() => [...document.querySelectorAll('.cb-card, .cb-kpi')].every(e => e.getAnimations().every(a => a.playState !== 'running'))", timeout=10000)
        before = pg.evaluate("() => [...document.querySelectorAll('.cb-card')].map(c => { const r = c.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; })")
        cw = card.evaluate("c => c.querySelector('.cb-chart')?.getBoundingClientRect().width || 0")
        title = card.locator(".cb-card-title").inner_text()
        card.locator(":scope > .cb-sxbtn").click()
        time.sleep(0.7)
        st = card.evaluate("""c => { const r = c.getBoundingClientRect(); return { open: c.hasAttribute('data-open'), role: c.getAttribute('role'),
          l: r.left, r: innerWidth - r.right, t: r.top, b: innerHeight - r.bottom, w: r.width, vw: innerWidth,
          back: !!document.querySelector('.cb-sx-backdrop'), focus: document.activeElement.className,
          chartW: c.querySelector('.cb-chart')?.getBoundingClientRect().width || 0,
          canvasW: c.querySelector('.cb-chart canvas')?.getBoundingClientRect().width || 0,
          text: c.innerText }; }""")
        ok(st["open"] and st["role"] == "dialog" and st["back"], f"[{theme}] expand {title}: not open as a dialog")
        ok(abs(st["l"] - st["r"]) <= 2 and abs(st["t"] - st["b"]) <= 2 and st["w"] >= st["vw"] - 60,
           f"[{theme}] expand {title}: panel not centred / large {st}")
        ok(st["chartW"] > cw + 100 and st["canvasW"] >= st["chartW"] - 4, f"[{theme}] expand {title}: chart not redrawn larger ({cw} -> {st['chartW']}, canvas {st['canvasW']})")
        ok(title in st["text"] and "cb-sx-close" in st["focus"], f"[{theme}] expand {title}: title/focus")
        if SHOTS and i == 0:
            pg.screenshot(path=str(SHOTS / f"{theme}_expanded_{i}.png"))
        if how == "x":
            card.locator(".cb-sx-close").click()
        elif how == "esc":
            pg.keyboard.press("Escape")
        else:
            pg.mouse.click(6, 450)
        time.sleep(0.9)
        after = pg.evaluate("() => [...document.querySelectorAll('.cb-card')].map(c => { const r = c.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; })")
        closed = card.evaluate("c => !c.hasAttribute('data-open') && !document.querySelector('.cb-sx-backdrop') && document.activeElement.classList.contains('cb-sxbtn')")
        ok(closed, f"[{theme}] expand {title}: not closed via {how} or focus not returned")
        ok(after == before, f"[{theme}] expand {title}: page layout changed after closing via {how}: "
           + str([(i, a, b) for i, (a, b) in enumerate(zip(before, after)) if a != b][:3]))
        card.evaluate("c => c.removeAttribute('data-test-card')")
        print(f"  [{theme}] expand '{title}': panel {st['w']:.0f}px, chart {cw:.0f} -> {st['chartW']:.0f}px, closed via {how}")


def check_theme_persist(pg):
    pg.goto(f"{BASE}/data-quality")
    settle(pg)
    pg.get_by_role("button", name="Light").click()
    time.sleep(0.3)
    pg.reload()
    settle(pg)
    ok(pg.evaluate("() => document.documentElement.dataset.theme") == "light", "theme not kept after reload")
    pg.get_by_role("button", name="Dark").click()


def check_tables(pg):
    pg.goto(f"{BASE}/orders?ostatus=Lost")
    settle(pg, 1.5)
    row = pg.locator(".cb-table tbody tr[data-selectable]").nth(2)
    oid = row.locator("td").first.inner_text().strip()
    row.click()
    pg.wait_for_url(f"**order={oid}**", timeout=10000)
    settle(pg)
    ok(f"Order {oid}" in pg.locator(".cb-note").first.inner_text(), "row selection did not open the order detail")
    with pg.expect_download() as d:
        pg.get_by_role("button", name="Export CSV").first.click()
    text = Path(d.value.path()).read_text(encoding="utf-8")
    lines = text.strip().splitlines()
    ok(lines[0].startswith("order_id,order_status") and len(lines) == 1 + REF["all"]["kpis"]["lost"], f"CSV export: {lines[:2]} ({len(lines)} lines)")
    print(f"  table: selected order {oid}; CSV {len(lines) - 1} rows")


def check_phone(b):
    ctx = b.new_context(viewport={"width": 390, "height": 844})
    pg = ctx.new_page()
    for path in PAGES:
        pg.goto(f"{BASE}{path}?theme=light")
        settle(pg, 1.5)
        ok(not pg.evaluate("() => document.documentElement.scrollWidth > innerWidth + 1"), f"[phone] {path}: horizontal overflow")
    pg.goto(f"{BASE}/")
    settle(pg, 2)
    pg.get_by_role("button", name="Open navigation").click()
    time.sleep(0.5)
    ok(pg.locator(".cb-sidebar[data-open]").count() == 1, "[phone] menu did not open")
    pg.keyboard.press("Escape")
    pg.locator(".cb-card:has(> .cb-sxbtn)").nth(1).evaluate("c => c.setAttribute('data-test-card', '1')")
    card = pg.locator("[data-test-card]")
    card.scroll_into_view_if_needed()
    card.locator(":scope > .cb-sxbtn").click()
    time.sleep(0.8)
    r = card.evaluate("c => { const r = c.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom, innerWidth, innerHeight]; }")
    ok(r[0] >= 0 and r[1] <= r[4] and r[2] >= 0 and r[3] <= r[5], f"[phone] panel does not fit: {r}")
    if SHOTS:
        pg.screenshot(path=str(SHOTS / "phone_expanded.png"))
    pg.keyboard.press("Escape")
    ctx.close()
    print("  phone: no overflow on 7 pages; menu and expand panel fit")


if SHOTS:
    SHOTS.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)[:200]))
    for theme in ("dark", "light"):
        check_pages(pg, theme, errs)
        check_expand(pg, theme)
    check_kpis(pg)
    check_filters_and_nav(pg)
    check_chart_click(pg)
    check_tables(pg)
    check_theme_persist(pg)
    ok(not errs, f"console errors during interactions: {errs[:3]}")
    check_phone(b)
    b.close()

print(f"\n{checks - len(fails)}/{checks} checks passed")
for f in fails:
    print("FAIL", f)
sys.exit(1 if fails else 0)
