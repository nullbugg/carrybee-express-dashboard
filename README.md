# CarryBee Express · Logistics Operations Analytics Dashboard

A Next.js dashboard for the CarryBee Express Ltd. Data Analyst assessment, built to run on Vercel with
no database. It answers the six SQL questions and has seven pages for exploring delivery outcomes, SLA
compliance, cities, delivery men, individual orders and City Change cases.

> **Live app:** <https://carrybee-express-dashboard.vercel.app>  
> **Repository:** <https://github.com/nullbugg/carrybee-express-dashboard>

The app lives in [`web/`](web/). See [`web/README.md`](web/README.md) for how it works, local development,
tests and Vercel deployment.

## Repository layout

| Path | Contents |
|---|---|
| `web/` | The Next.js app (pages, components, calculations, bundled JSON datasets, tests) |
| `data/` | The four source Excel files (source of truth, never modified) |
| `sql/` | The six assessment queries Q1–Q6 |
| `database/` | The PostgreSQL schema and views, the data-quality checks, and the read-only role definition |

`web/` uses `data/`, `sql/` and `database/` only to rebuild its JSON datasets (`npm run data`) and in the
tests that check that the SQL shown in the app is byte-identical to these files. At runtime the app reads
nothing outside `web/`.

## Quick start

```bash
cd web
npm ci
npm run dev        # http://localhost:3000
```

## Deploy to Vercel

1. In Vercel, choose **Add New → Project** and import this repository.
2. Set **Root Directory** to `web` (Next.js is detected automatically).
3. Leave **Environment Variables** empty: the app needs none.
4. Click **Deploy**. Every push to `main` redeploys.

## History

The first version of this dashboard was a Streamlit app on Neon PostgreSQL. It has been removed from the
repository, but it is still in the git history (commit `88bfab6` and earlier). The tests in `web/` compare
every order fact, KPI, table and SQL result with that version's output.
