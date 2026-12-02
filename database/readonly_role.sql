-- =====================================================================
-- Read-only database role for the public dashboard. Run once, as the owner role
-- (e.g. neondb_owner), AFTER database/import_data.py has created the tables and views.
--
-- Create the role with SQL, NOT in the Neon console: roles created in the console
-- are members of neon_superuser (CREATEROLE, CREATEDB, BYPASSRLS), so they are not
-- read-only whatever you GRANT. A role created here has no memberships.
--
-- Use this role's connection string as DATABASE_URL in Streamlit Secrets. The import
-- keeps using the owner role from your local .env.
-- Replace <choose-a-strong-password> and neondb (your database name) before running.
-- =====================================================================
CREATE ROLE carrybee_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS
    NOREPLICATION PASSWORD '<choose-a-strong-password>';
GRANT CONNECT ON DATABASE neondb TO carrybee_app;
GRANT USAGE ON SCHEMA public TO carrybee_app;
GRANT SELECT ON customers, delivery_men, orders, order_logs, import_runs,
               vw_order_facts, vw_city_change_events TO carrybee_app;
ALTER ROLE carrybee_app SET default_transaction_read_only = on;
ALTER ROLE carrybee_app SET statement_timeout = '15s';
ALTER ROLE carrybee_app SET idle_in_transaction_session_timeout = '60s';

-- Check (connected as carrybee_app): reads work, writes fail.
--   SELECT count(*) FROM vw_order_facts;                 -- 700
--   BEGIN READ WRITE; DELETE FROM orders; ROLLBACK;      -- permission denied for table orders
