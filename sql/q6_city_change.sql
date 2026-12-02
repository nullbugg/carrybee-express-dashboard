-- =====================================================================
-- Q6. City Change cases from order_logs
-- Assumptions:
--  * A City Change is a log whose description contains "City Change", e.g.
--    "On hold - City Change processed. Delivery City: X -> Y. Reason: R".
--    current_status = 'Hold' alone is NOT used: "On hold - Customer
--    Unreachable" is also a Hold.
--  * city_change_reason = the text after "Reason:" in that description.
--  * One row per order: DISTINCT ON keeps the first City Change log, so an
--    order with several such logs is never counted twice.
--  * final_status = orders.order_status.
--  * aging_hours = order_delivery_date - order_pickup_date (same as Q1).
--  * sla_breached uses Q1's rule with the final delivery_city.
-- =====================================================================

-- @part: q6a | City Change orders
WITH cc AS (
    SELECT DISTINCT ON (l.order_id)
           l.order_id,
           substring(l.description FROM 'Reason:\s*(.*)$') AS city_change_reason
    FROM order_logs l
    WHERE l.description ILIKE '%city change%'
    ORDER BY l.order_id, l.log_creation_time, l.id
)
SELECT o.order_id,
       btrim(cc.city_change_reason)                                 AS city_change_reason,
       o.order_status                                               AS final_status,
       ROUND(EXTRACT(EPOCH FROM (o.order_delivery_date - o.order_pickup_date)) / 3600.0, 2) AS aging_hours,
       (o.order_delivery_date - o.order_pickup_date) >
           CASE WHEN o.pickup_city = o.delivery_city THEN INTERVAL '24 hours' ELSE INTERVAL '48 hours' END
                                                                    AS sla_breached
FROM cc
JOIN orders o ON o.order_id = cc.order_id
ORDER BY o.order_id;

-- @part: q6b | How many City Change orders were ultimately returned
SELECT COUNT(DISTINCT o.order_id)                                            AS city_change_orders,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.order_status = 'Return')   AS returned_orders,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.order_status = 'Delivery') AS delivered_orders,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.order_status = 'Lost')     AS lost_orders,
       (SELECT COUNT(*) FROM order_logs WHERE description ILIKE '%city change%') AS city_change_log_rows
FROM orders o
WHERE EXISTS (SELECT 1 FROM order_logs l
              WHERE l.order_id = o.order_id AND l.description ILIKE '%city change%');
