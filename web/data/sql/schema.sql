-- =====================================================================
-- CarryBee Express Ltd. - PostgreSQL schema (Neon / PostgreSQL 15+)
-- Idempotent: safe to run more than once. Tables are loaded 1:1 from the
-- four source workbooks by database/import_data.py; column names and values
-- are kept exactly as in the source.
-- =====================================================================

CREATE TABLE IF NOT EXISTS customers (
    id       BIGINT PRIMARY KEY,
    name     TEXT   NOT NULL,
    address  TEXT   NOT NULL                  -- format: "area, zone, city"
);

CREATE TABLE IF NOT EXISTS delivery_men (
    id            BIGINT    PRIMARY KEY,
    name          TEXT      NOT NULL,
    working_area  TEXT      NOT NULL,
    joining_date  TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    order_id             BIGINT    PRIMARY KEY,
    order_status         TEXT      NOT NULL
                         CONSTRAINT orders_status_chk CHECK (order_status IN ('Delivery', 'Return', 'Lost')),
    customer_id          BIGINT    NOT NULL REFERENCES customers(id),
    delivery_man_id      BIGINT    NOT NULL REFERENCES delivery_men(id),
    pickup_city          TEXT      NOT NULL,
    delivery_city        TEXT      NOT NULL,   -- final delivery city (after any City Change)
    order_pickup_date    TIMESTAMP NOT NULL,   -- equals the 'Picked' log time
    order_delivery_date  TIMESTAMP NOT NULL,   -- time of the final outcome (Delivery / Return / Lost)
    CONSTRAINT orders_dates_chk CHECK (order_delivery_date >= order_pickup_date)
);

-- Event history: several rows per order. Never count these rows as orders.
CREATE TABLE IF NOT EXISTS order_logs (
    id                 BIGINT    PRIMARY KEY,
    order_id           BIGINT    NOT NULL REFERENCES orders(order_id),
    current_status     TEXT      NOT NULL,
    description        TEXT      NOT NULL,
    city               TEXT      NOT NULL,
    log_creation_time  TIMESTAMP NOT NULL,
    log_update_time    TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_orders_customer_id         ON orders (customer_id);
CREATE INDEX IF NOT EXISTS ix_orders_delivery_man_id     ON orders (delivery_man_id);
CREATE INDEX IF NOT EXISTS ix_orders_order_delivery_date ON orders (order_delivery_date);
CREATE INDEX IF NOT EXISTS ix_orders_delivery_city       ON orders (delivery_city);
CREATE INDEX IF NOT EXISTS ix_logs_order_id              ON order_logs (order_id);
CREATE INDEX IF NOT EXISTS ix_logs_current_status        ON order_logs (current_status);
CREATE INDEX IF NOT EXISTS ix_logs_log_creation_time     ON order_logs (log_creation_time);

-- Import bookkeeping: one row per successful import (file hashes, counts).
CREATE TABLE IF NOT EXISTS import_runs (
    run_id        BIGSERIAL PRIMARY KEY,
    imported_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    source_hash   TEXT        NOT NULL,
    row_counts    JSONB       NOT NULL
);

-- ---------------------------------------------------------------------
-- City Change events: one row per order (the first City Change log).
-- Identified by the description text, NOT by current_status = 'Hold'
-- ('On hold - Customer Unreachable' is also a Hold).
-- Description format:
--   On hold - City Change processed. Delivery City: <from> -> <to>. Reason: <reason>
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_city_change_events AS
SELECT DISTINCT ON (l.order_id)
       l.order_id,
       l.id                                   AS log_id,
       l.log_creation_time                    AS city_change_time,
       m[1]                                   AS from_city,
       m[2]                                   AS to_city,
       m[3]                                   AS city_change_reason,
       l.description
FROM order_logs l
CROSS JOIN LATERAL (
    SELECT regexp_match(l.description,
           'Delivery City:\s*(.+?)\s*->\s*(.+?)\.\s*Reason:\s*(.+?)\s*$') AS m
) x
WHERE l.description ILIKE '%city change%'
ORDER BY l.order_id, l.log_creation_time, l.id;

-- ---------------------------------------------------------------------
-- Order facts: one row per order with every derived metric the dashboard
-- uses. Single SQL source of truth for aging, SLA and City Change flags.
--   aging_hours  = order_delivery_date - order_pickup_date (hours)
--   sla_hours    = 24 if pickup_city = delivery_city else 48
--   sla_breached = aging strictly greater than sla_hours (all outcomes)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_order_facts AS
SELECT o.order_id,
       o.order_status,
       o.customer_id,
       c.name                                                     AS customer_name,
       NULLIF(btrim(split_part(c.address, ',', 3)), '')            AS registered_city,
       o.delivery_man_id,
       d.name                                                     AS delivery_man_name,
       d.working_area,
       o.pickup_city,
       o.delivery_city,
       o.order_pickup_date,
       o.order_delivery_date,
       o.order_delivery_date::date                                AS closure_date,
       CASE WHEN o.pickup_city = o.delivery_city THEN 'Same City' ELSE 'Outside City' END AS route_type,
       CASE WHEN o.pickup_city = o.delivery_city THEN 24 ELSE 48 END                       AS sla_hours,
       ROUND(EXTRACT(EPOCH FROM (o.order_delivery_date - o.order_pickup_date)) / 3600.0, 4) AS aging_hours,
       (o.order_delivery_date - o.order_pickup_date) >
           CASE WHEN o.pickup_city = o.delivery_city THEN INTERVAL '24 hours' ELSE INTERVAL '48 hours' END
                                                                  AS sla_breached,
       (cc.order_id IS NOT NULL)                                  AS has_city_change,
       cc.city_change_reason,
       cc.from_city                                               AS original_delivery_city
FROM orders o
JOIN customers    c ON c.id = o.customer_id
JOIN delivery_men d ON d.id = o.delivery_man_id
LEFT JOIN vw_city_change_events cc ON cc.order_id = o.order_id;
