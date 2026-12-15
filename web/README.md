# CarryBee Express Dashboard — Next.js (Vercel) edition

The CarryBee Express logistics dashboard as a Next.js web app that runs entirely on Vercel, with **no
database**. It has the same seven pages, KPIs, filters, charts and calculations as the first version of
the dashboard (Streamlit on PostgreSQL, since removed from this repository). The four source Excel files in `../data/` are the source of
truth. They are converted once into compact JSON in `web/data/`, and every number is computed from that
JSON on the server.

| Page | Path |
|---|---|
| Overview | `/` |
| City Performance | `/city-performance` |
| Delivery Man Performance | `/delivery-men` |
| Order Analysis | `/orders` |
| City Change Analysis | `/city-change` |
| SQL Assessment (Q1–Q6) | `/sql-assessment` |
| Data Quality / About | `/data-quality` |

## Stack

Next.js 16 (App Router, Server Components, Cache Components) · React 19 · TypeScript · Tailwind CSS 4 ·
Apache ECharts 6 · Lucide icons. Tests use Vitest and Playwright (Python).

ECharts was chosen over Recharts because the dashboard needs a route heatmap, a box plot that shows
every order, zoom/pan, and animated updates; ECharts has all of these built in.

## How it works

* **Data.** `scripts/convert_excel.py` reads `../data/*.xlsx` with pandas (the same reader the original
  PostgreSQL import used) and writes `data/{customers,delivery_men,orders,order_logs}.json` in a
  `{columns, rows}` table format. Every record and column is kept, timestamps are exact to the second,
  and `meta.json` records row counts and the SHA-256 of each source file. The Excel files are never
  modified.
* **Calculations.** `lib/core/` ports the original rules line by line. `dataset.ts` rebuilds the
  `vw_order_facts` and `vw_city_change_events` views; `calc.ts` ports `utils/calculations.py` and the
  services (KPIs, daily summary, city and rider tables, Q5 flags, weekly trend); `format.ts` rounds
  numbers exactly as Python does. Pages compute on the server and send the browser only what each chart,
  table or tile shows.
* **Filters** live in the URL (`?from=…&to=…&city=…&status=…`), so they survive reloads, can be shared,
  and are carried to the other pages from the sidebar. Chart clicks filter too: an order-status bar sets
  the status filter, and a city bar opens that city's detail.
* **SQL Assessment and Data Quality.** `scripts/run_sql.ts` loads the same rows into PGlite (PostgreSQL
  compiled to WebAssembly, running in-process) and runs the original `sql/q1…q6*.sql` files and
  `database/validation.sql` unchanged. It writes `data/sql_results.json`, and the pages show those
  results next to the query text. Custom SQL is not run on the public site; the original public
  deployment did not run it either.
* **Full-section expand.** Every section that holds a graph has an expand button. It moves the live
  section (title, description, charts, legends, meters and notes) into a large centred panel over a
  dimmed, blurred page. Charts are redrawn at the panel size and keep their tooltips, zoom/pan and
  click-to-filter. Close with ×, Esc or a click on the backdrop. Focus is trapped while the panel is open
  and returned to the button afterwards.
* **Design.** Glass cards, Dark and Light themes (no flash on load, remembered per browser, `?theme=`
  works too), count-up KPIs, progress bars that are always a real share of a real whole, chart entrance
  and update animations, page transitions, hover states, and a responsive layout down to phone width.
  `prefers-reduced-motion` turns animation off.

No database, connection string, API key or other secret exists anywhere in this app. All data it serves
is the public, fictitious assessment dataset, and it is read-only.

## Local development

Requirements: Node.js ≥ 20.9 (tested on 24). Python 3 is only needed to re-convert the Excel files
and for the browser test: `pip install -r requirements-dev.txt` (then `playwright install` for the test).

```bash
cd web
npm ci
npm run dev                 # http://localhost:3000
```

Checks:

```bash
npm run typecheck && npm run lint
npm test                    # 71 parity tests against the original app (see below)
npm run build && npm start  # production build on http://localhost:3000
PYTHONUTF8=1 python tests/e2e_web.py http://localhost:3000 build/e2e   # browser test, both themes + phone
```

To rebuild the datasets after the Excel files change:

```bash
npm run data                # data:excel (Python) then data:sql (PGlite); commit web/data/ afterwards
```

### Parity with the original version

`tests/reference/` holds reference results exported once from the original Python code (the
Streamlit version, now removed; it is still in the git history) running on the original PostgreSQL
database. The tests check against them:

* every one of the 700 order facts and 111 City Change events, field by field;
* KPIs, daily summary, city ranking, route matrix, delivery-man ranking with Q5 flags, and the weekly
  trend, for five filter scenarios;
* every result of the six SQL questions and of the Data Quality checks (PGlite against Neon);
* the interpretation sentences of the SQL page, word for word;
* number formatting against Python on 3,957 values, including exact half-way ties;
* the SQL text shown, which must be byte-identical to `sql/` and `database/`.

## Deploy to Vercel

1. Push the repository to GitHub (the app lives in `web/`).
2. In Vercel, choose **Add New → Project**, then import the repository.
3. Set **Root Directory** to `web`. The framework is detected as Next.js; `vercel.json` sets
   `npm ci` / `npm run build`.
4. Leave **Environment Variables** empty: the app needs none.
5. Click **Deploy**. Each push to the production branch redeploys.

With the Vercel CLI instead: run `cd web && npx vercel` (preview) and then `npx vercel --prod`.

The build output has static pages (SQL Assessment, Data Quality) and prerendered shells whose filtered
content streams from Vercel Functions (the five filterable pages). The datasets are bundled with the
app, so there are no external calls at runtime.
