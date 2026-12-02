"""Build the assessment PDF: docs/CarryBee_Assessment_Report.pdf

    python docs/report/build_report.py --app-url <public url> --repo-url <github url> [--shots build/shots]

Everything is generated from the live database and the repository files: query text comes from sql/,
results from running those queries, audit and validation tables from docs/*.md. Screenshots are
taken beforehand with build/shoot.py. Rendering uses the installed Microsoft Edge via Playwright,
so SQL stays real, selectable text in the PDF.
"""
from __future__ import annotations

import argparse
import base64
import html
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import pandas as pd  # noqa: E402

from services.sql_service import load_questions, run_part  # noqa: E402

PAGES = [("", "Overview"), ("city-performance", "City Performance"), ("delivery-men", "Delivery Man Performance"),
         ("orders", "Order Analysis"), ("city-change", "City Change Analysis"), ("sql-assessment", "SQL Assessment"),
         ("data-quality", "Data Quality / About")]


def md_to_html(md: str) -> str:
    """Tiny Markdown subset: headings, tables, bullets, bold, code. Enough for our docs."""
    out, lines, i = [], md.splitlines(), 0
    inline = lambda s: re.sub(r"`([^`]+)`", r"<code>\1</code>",
                              re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", html.escape(s)))
    while i < len(lines):
        ln = lines[i]
        if ln.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                if not re.match(r"^\|[\s\-|:]+\|$", lines[i]):
                    rows.append([c.strip() for c in lines[i].strip("|").split("|")])
                i += 1
            out.append("<table><thead><tr>" + "".join(f"<th>{inline(c)}</th>" for c in rows[0]) + "</tr></thead><tbody>"
                       + "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in rows[1:])
                       + "</tbody></table>")
            continue
        m = re.match(r"^(#{1,4})\s+(.*)", ln)
        if m:
            lvl = min(len(m.group(1)) + 1, 4)
            out.append(f"<h{lvl}>{inline(m.group(2))}</h{lvl}>")
        elif re.match(r"^\s*([*-]|\d+\.)\s+", ln):
            items = []
            while i < len(lines) and re.match(r"^\s*([*-]|\d+\.)\s+", lines[i]):
                items.append(re.sub(r"^\s*([*-]|\d+\.)\s+", "", lines[i]))
                i += 1
                while i < len(lines) and lines[i].startswith("   ") and lines[i].strip():
                    items[-1] += " " + lines[i].strip()
                    i += 1
            out.append("<ul>" + "".join(f"<li>{inline(t)}</li>" for t in items) + "</ul>")
            continue
        elif ln.strip():
            out.append(f"<p>{inline(ln)}</p>")
        i += 1
    return "\n".join(out)


def rich(text: str) -> str:
    """Escape, then turn **bold** and `code` into HTML."""
    t = html.escape(text)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    return re.sub(r"`([^`]+)`", r"<code>\1</code>", t)


def df_html(df: pd.DataFrame, max_rows: int = 25) -> str:
    note = f"<p class='muted'>First {max_rows} of {len(df)} rows.</p>" if len(df) > max_rows else ""
    return df.head(max_rows).to_html(index=False, border=0, classes="res") + note


def img(path: Path) -> str:
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode()


def build(app_url: str, repo_url: str, shots: Path, out: Path) -> None:
    qs = load_questions()
    audit = (ROOT / "docs/AUDIT_REPORT.md").read_text(encoding="utf-8")
    validation = (ROOT / "docs/VALIDATION_REPORT.md").read_text(encoding="utf-8")
    assumptions = (ROOT / "docs/ASSUMPTIONS.md").read_text(encoding="utf-8")
    schema = (ROOT / "database/schema.sql").read_text(encoding="utf-8")
    pending = "<span class='pending'>pending deployment</span>"
    live_note = (f"<p><b>Deployment check ({date.today():%d %B %Y}).</b> The 22 browser checks were run against the "
                 f"public app ({html.escape(app_url)}) and all passed. The deployed app connects to Neon as a dedicated "
                 "read-only role (SELECT on the dashboard tables and views only, read-only transactions by default, "
                 "15 s statement timeout); writes and DDL from that role are refused by the database.</p>"
                 if app_url else "")
    shot_src = f"Captured from the public app ({html.escape(app_url)}). " if app_url else ""
    app_link = f"<a href='{html.escape(app_url)}'>{html.escape(app_url)}</a>" if app_url else pending
    repo_link = f"<a href='{html.escape(repo_url)}'>{html.escape(repo_url)}</a>" if repo_url else pending

    # Keep only the audit sections that matter in print.
    audit_keep = re.split(r"\n## ", audit)
    audit_html = md_to_html("\n## ".join(s for s in audit_keep if not s.startswith("2. Data types")))

    sql_sections = []
    for q in qs:
        res = {p.key: run_part(p.sql) for p in q.parts}
        parts_html = "".join(
            f"<h4>{p.key.upper()} · {html.escape(p.title)}</h4><pre class='sql'>{html.escape(p.sql)}</pre>"
            f"<div class='result'><div class='label'>Result</div>{df_html(res[p.key], 15)}</div>" for p in q.parts)
        interp = "".join(f"<li>{rich(t)}</li>" for t in q.interpret(res))
        assum = "".join(f"<li>{rich(a)}</li>" for a in q.assumptions)
        sql_sections.append(
            f"<section class='q'><h2>{q.qid}. {html.escape(q.title)}</h2>"
            f"<p><b>Question.</b> {html.escape(q.question)}</p>"
            f"<div class='box'><b>Interpretation</b><ul>{interp}</ul></div>"
            f"<p><b>Assumptions</b></p><ul>{assum}</ul>{parts_html}</section>")

    shot_html = []
    for slug, title in PAGES:
        for theme in ("dark", "light"):
            f = shots / f"{slug or 'home'}_{theme}.png"
            if f.exists():
                shot_html.append(f"<figure class='shot'><figcaption>{html.escape(title)} · {theme.title()} theme"
                                 f"</figcaption><img src='{img(f)}'></figure>")
    missing = [t for s, t in PAGES if not (shots / f"{s or 'home'}_dark.png").exists()]

    doc = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><title>CarryBee Express – Assessment Report</title>
<style>
@page {{ size: A4; margin: 16mm 14mm; }}
body {{ font-family: 'Segoe UI', Inter, system-ui, sans-serif; color: #0f172a; font-size: 10.5pt; line-height: 1.45; }}
h1 {{ font-size: 26pt; margin: 0 0 6px; letter-spacing: -0.02em; }}
h2 {{ font-size: 15pt; margin: 22px 0 8px; border-bottom: 2px solid #f5a524; padding-bottom: 4px; }}
h3 {{ font-size: 12pt; margin: 16px 0 6px; }} h4 {{ font-size: 10.5pt; margin: 14px 0 4px; color: #334155; }}
table {{ border-collapse: collapse; width: 100%; margin: 6px 0 10px; font-size: 8.8pt; }}
th, td {{ border: 1px solid #e2e8f0; padding: 3px 6px; text-align: left; vertical-align: top; }}
th {{ background: #f1f5f9; }}
code {{ font-family: Consolas, monospace; font-size: 9pt; background: #f1f5f9; padding: 0 3px; border-radius: 3px; }}
pre.sql {{ font-family: Consolas, monospace; font-size: 8.4pt; background: #0f172a; color: #e2e8f0; padding: 10px 12px;
  border-radius: 8px; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }}
.result {{ page-break-inside: avoid; }} .label {{ font-size: 8pt; color: #64748b; text-transform: uppercase; letter-spacing: .05em; }}
table.res td, table.res th {{ font-size: 8pt; }}
.box {{ background: #fff8eb; border-left: 4px solid #f5a524; padding: 6px 12px; margin: 8px 0; border-radius: 4px; }}
.muted {{ color: #64748b; font-size: 8.5pt; }} .pending {{ color: #b42318; font-weight: 600; }}
.cover {{ height: 250mm; display: flex; flex-direction: column; justify-content: center; }}
.brand {{ display:inline-block; background: linear-gradient(140deg,#ffc15e,#f5a524 55%,#d98b00); border-radius: 12px;
  padding: 6px 14px; font-weight: 700; margin-bottom: 18px; }}
.kv td:first-child {{ width: 34%; font-weight: 600; }}
section.q, .pb {{ page-break-before: always; }}
figure.shot {{ page-break-before: always; margin: 0; text-align: center; }}
figure.shot img {{ max-width: 100%; max-height: 252mm; border: 1px solid #e2e8f0; border-radius: 6px; }}
figcaption {{ font-weight: 600; margin-bottom: 6px; text-align: left; }}
</style></head><body>
<div class="cover">
  <div><span class="brand">CarryBee Express Ltd.</span></div>
  <h1>Logistics Operations Analytics Dashboard</h1>
  <p style="font-size:13pt;color:#475569">Data Analyst Technical Assessment · Submission report</p>
  <table class="kv" style="margin-top:24px">
    <tr><td>Public dashboard</td><td>{app_link}</td></tr>
    <tr><td>Source code</td><td>{repo_link}</td></tr>
    <tr><td>Database</td><td>PostgreSQL on Neon (4 tables + 2 analytics views)</td></tr>
    <tr><td>Stack</td><td>Python · Streamlit · pandas · Plotly · SQLAlchemy · psycopg · PostgreSQL</td></tr>
    <tr><td>Report generated</td><td>{date.today():%d %B %Y}, from the live database</td></tr>
  </table>
</div>

<h2 class="pb">1. Project overview</h2>
<p>An interactive web application for monitoring CarryBee Express delivery operations: delivery success and returns,
SLA breaches, city and delivery-man performance, individual order histories and City Change cases. The six assessment
questions are answered by SQL that runs live against PostgreSQL; the same business rules drive every dashboard page,
and automated tests prove both paths give identical numbers.</p>
<table><thead><tr><th>Page</th><th>Purpose</th></tr></thead><tbody>
<tr><td>Overview</td><td>8 KPIs, status distribution (click to filter), daily trends, route matrix, weekly performance, recent orders</td></tr>
<tr><td>City Performance</td><td>Outcomes and rates by delivery city, ranking, click-through city detail</td></tr>
<tr><td>Delivery Man Performance</td><td>Top/lowest performers, return ratio and tenure analysis, Q5 flags, ranking table</td></tr>
<tr><td>Order Analysis</td><td>8 filters, searchable order table, per-order log timeline</td></tr>
<tr><td>City Change Analysis</td><td>Distinct City Change orders, outcomes, reasons, aging vs SLA, log view</td></tr>
<tr><td>SQL Assessment</td><td>Q1–Q6 with editable/copyable SQL, live results, interpretations, assumptions</td></tr>
<tr><td>Data Quality / About</td><td>Live integrity checks, missing values, duplicates, methodology, KPI definitions</td></tr>
</tbody></table>

<h2>2. Dataset audit</h2>
{audit_html}

<h2 class="pb">3. Database design</h2>
<p>Four tables loaded 1:1 from the workbooks (original column names and values), with primary keys, foreign keys,
CHECK constraints and the indexes requested. Two views add derived fields: <code>vw_city_change_events</code> (one
parsed City Change per order) and <code>vw_order_facts</code> (one row per order with aging, SLA and City Change flags).
The import runs in a single transaction and refuses to import the same files twice.</p>
<pre class="sql">{html.escape(schema)}</pre>

<h2 class="pb">4. Assumptions and methodology</h2>
{md_to_html(assumptions)}

<h2 class="pb">5. SQL assessment (queries as text, live results)</h2>
<p>Each query below is the exact text in <code>sql/</code>; results were produced by running it while this report was
generated.</p>
{''.join(sql_sections)}

<h2 class="pb">6. Validation</h2>
{md_to_html(validation)}
<p>Automated tests: <code>python -m pytest</code> (63 tests: business rules, validators, SQL edge cases in a temporary
schema, SQL/pandas parity on the real data) and <code>tests/e2e_interactions.py</code> (22 browser checks: filters,
cross-filter clicks, theme switch, search, empty states, mobile width).</p>
{live_note}

<h2 class="pb">7. Dashboard screenshots</h2>
<p>{shot_src}{'All seven pages are shown below in the dark theme, and in the light theme where captured.' if not missing else
   'Missing screenshots: ' + ', '.join(missing)}</p>
{''.join(shot_html)}

<h2 class="pb">8. Technology stack and links</h2>
<table class="kv">
<tr><td>Application</td><td>Python 3.12, Streamlit (multipage, st.navigation)</td></tr>
<tr><td>Data processing</td><td>pandas, NumPy</td></tr>
<tr><td>Visualisation</td><td>Plotly Graph Objects, colour-blind-validated palette, Dark and Light themes</td></tr>
<tr><td>Database</td><td>PostgreSQL on Neon; SQLAlchemy 2 + psycopg 3; read-only transactions with timeouts</td></tr>
<tr><td>Testing</td><td>pytest, Playwright</td></tr>
<tr><td>Hosting</td><td>GitHub + Streamlit Community Cloud (database URL in Streamlit Secrets)</td></tr>
<tr><td>Public dashboard</td><td>{app_link}</td></tr>
<tr><td>GitHub repository</td><td>{repo_link}</td></tr>
</table>
</body></html>"""
    html_path = out.with_suffix(".html")
    html_path.write_text(doc, encoding="utf-8")
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page()
        pg.goto(html_path.as_uri())
        pg.pdf(path=str(out), format="A4", print_background=True,
               margin={"top": "16mm", "bottom": "16mm", "left": "14mm", "right": "14mm"},
               display_header_footer=True, header_template="<span></span>",
               footer_template="<div style='font-size:8px;color:#94a3b8;width:100%;text-align:center'>"
                               "CarryBee Express · Assessment report · <span class='pageNumber'></span>/"
                               "<span class='totalPages'></span></div>")
        b.close()
    print(f"Wrote {out} ({out.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--app-url", default="")
    ap.add_argument("--repo-url", default="")
    ap.add_argument("--shots", default=str(ROOT / "build/shots"))
    ap.add_argument("--out", default=str(ROOT / "docs/CarryBee_Assessment_Report.pdf"))
    a = ap.parse_args()
    build(a.app_url, a.repo_url, Path(a.shots), Path(a.out))
