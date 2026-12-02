-- =====================================================================
-- Q5. Delivery men with tenure > 30 days and return ratio > 20%
-- Assumptions:
--  * Reference date = MAX(order_delivery_date) in the data (21 Apr 2026),
--    because the data is historical.
--  * tenure_days = reference date - joining_date, in whole calendar days.
--  * return_ratio = returned orders / ALL orders assigned to the rider
--    (Delivery + Return + Lost). Riders with no orders have no ratio and
--    are excluded (NULLIF avoids division by zero).
--  * Both thresholds are strict: > 30 days and > 0.20.
-- =====================================================================

-- @part: q5 | Delivery men meeting both conditions
WITH ref AS (
    SELECT MAX(order_delivery_date)::date AS ref_date FROM orders
),
stats AS (
    SELECT delivery_man_id,
           COUNT(*)                                        AS total_orders,
           COUNT(*) FILTER (WHERE order_status = 'Return') AS returned_orders
    FROM orders
    GROUP BY delivery_man_id
)
SELECT d.id                                                         AS delivery_man_id,
       d.name                                                       AS delivery_man_name,
       d.working_area,
       (r.ref_date - d.joining_date::date)                          AS tenure_days,
       s.total_orders,
       s.returned_orders,
       ROUND(s.returned_orders::numeric / NULLIF(s.total_orders, 0), 4) AS return_ratio
FROM delivery_men d
JOIN stats s ON s.delivery_man_id = d.id
CROSS JOIN ref r
WHERE (r.ref_date - d.joining_date::date) > 30
  AND s.returned_orders::numeric / NULLIF(s.total_orders, 0) > 0.20
ORDER BY return_ratio DESC, delivery_man_id;
