-- =====================================================================
-- Q2. Distinct customers who received more than one order in the last 7 days
-- Assumptions:
--  * The data is historical (it ends on 21 Apr 2026), so "last 7 days" is
--    anchored to the latest order_delivery_date in the data, not to today.
--  * Window = rolling 7 x 24 hours ending at that timestamp:
--      order_delivery_date >  max_ts - INTERVAL '7 days'   (exclusive)
--      order_delivery_date <= max_ts                       (inclusive)
--    The data ends at 05:16 on the last day, so a calendar-day window would
--    cover only ~6.2 days; the calendar variant is reported for comparison.
--  * "Received" = the order was delivered (order_status = 'Delivery').
--    The any-outcome count is shown alongside.
-- =====================================================================

-- @part: q2a | Customer count
WITH ref AS (SELECT MAX(order_delivery_date) AS max_ts FROM orders),
rolling AS (
    SELECT o.customer_id,
           COUNT(*) FILTER (WHERE o.order_status = 'Delivery') AS delivered,
           COUNT(*)                                            AS any_outcome
    FROM orders o CROSS JOIN ref r
    WHERE o.order_delivery_date >  r.max_ts - INTERVAL '7 days'
      AND o.order_delivery_date <= r.max_ts
    GROUP BY o.customer_id
),
calendar AS (
    SELECT o.customer_id,
           COUNT(*) FILTER (WHERE o.order_status = 'Delivery') AS delivered,
           COUNT(*)                                            AS any_outcome
    FROM orders o CROSS JOIN ref r
    WHERE o.order_delivery_date >= r.max_ts::date - 6
      AND o.order_delivery_date <  r.max_ts::date + 1
    GROUP BY o.customer_id
)
SELECT (SELECT max_ts FROM ref) - INTERVAL '7 days'                 AS window_start_exclusive,
       (SELECT max_ts FROM ref)                                     AS window_end_inclusive,
       (SELECT COUNT(*) FROM rolling  WHERE delivered   > 1)        AS customers_gt1_delivered,
       (SELECT COUNT(*) FROM rolling  WHERE any_outcome > 1)        AS customers_gt1_any_outcome,
       (SELECT COUNT(*) FROM calendar WHERE delivered   > 1)        AS calendar_window_gt1_delivered,
       (SELECT COUNT(*) FROM calendar WHERE any_outcome > 1)        AS calendar_window_gt1_any_outcome;

-- @part: q2b | Supporting customer list (delivered orders in the window)
WITH ref AS (SELECT MAX(order_delivery_date) AS max_ts FROM orders)
SELECT c.id                                                         AS customer_id,
       c.name                                                       AS customer_name,
       COUNT(*)                                                     AS delivered_orders_last_7_days,
       MIN(o.order_delivery_date)                                   AS first_delivery_in_window,
       MAX(o.order_delivery_date)                                   AS last_delivery_in_window
FROM orders o
JOIN customers c ON c.id = o.customer_id
CROSS JOIN ref r
WHERE o.order_status = 'Delivery'
  AND o.order_delivery_date >  r.max_ts - INTERVAL '7 days'
  AND o.order_delivery_date <= r.max_ts
GROUP BY c.id, c.name
HAVING COUNT(*) > 1
ORDER BY delivered_orders_last_7_days DESC, c.id;
