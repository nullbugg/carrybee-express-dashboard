-- =====================================================================
-- Read-only database role for the public dashboard (run once, as the owner role,
-- AFTER database/import_data.py has created the tables and views).
--
-- On Neon: create the role in the console (Branch -> Roles -> New role, name
-- `carrybee_reader`), which generates its password. Then run the GRANTs below in
-- the SQL Editor. Use that role's connection string as DATABASE_URL in Streamlit
-- Secrets. The import keeps using the owner role from your local .env.
--
-- On plain PostgreSQL instead, create it yourself (choose your own password):
--   CREATE ROLE carrybee_reader LOGIN PASSWORD '<choose-a-strong-password>';
-- =====================================================================
GRANT CONNECT ON DATABASE neondb TO carrybee_reader;      -- replace neondb with your database name
GRANT USAGE ON SCHEMA public TO carrybee_reader;
GRANT SELECT ON customers, delivery_men, orders, order_logs, import_runs,
               vw_order_facts, vw_city_change_events TO carrybee_reader;
ALTER ROLE carrybee_reader SET default_transaction_read_only = on;
ALTER ROLE carrybee_reader SET statement_timeout = '15s';
