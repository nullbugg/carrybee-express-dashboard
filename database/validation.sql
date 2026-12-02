-- =====================================================================
-- Post-import integrity checks. One row per check; failing_rows = 0 means PASS.
-- Run in psql, or see the Data Quality page, which executes this file live.
-- severity 'info' = a documented data characteristic, not an error.
-- =====================================================================
SELECT * FROM (
    SELECT 1 AS n, 'Row count: customers = 180' AS check_name, 'error' AS severity,
           ABS((SELECT COUNT(*) FROM customers) - 180) AS failing_rows
    UNION ALL SELECT 2, 'Row count: delivery_men = 48', 'error', ABS((SELECT COUNT(*) FROM delivery_men) - 48)
    UNION ALL SELECT 3, 'Row count: orders = 700', 'error', ABS((SELECT COUNT(*) FROM orders) - 700)
    UNION ALL SELECT 4, 'Row count: order_logs = 4052', 'error', ABS((SELECT COUNT(*) FROM order_logs) - 4052)
    UNION ALL SELECT 5, 'FK orders.customer_id -> customers.id', 'error',
           (SELECT COUNT(*) FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE c.id IS NULL)
    UNION ALL SELECT 6, 'FK orders.delivery_man_id -> delivery_men.id', 'error',
           (SELECT COUNT(*) FROM orders o LEFT JOIN delivery_men d ON d.id = o.delivery_man_id WHERE d.id IS NULL)
    UNION ALL SELECT 7, 'FK order_logs.order_id -> orders.order_id', 'error',
           (SELECT COUNT(*) FROM order_logs l LEFT JOIN orders o ON o.order_id = l.order_id WHERE o.order_id IS NULL)
    UNION ALL SELECT 8, 'order_status in (Delivery, Return, Lost)', 'error',
           (SELECT COUNT(*) FROM orders WHERE order_status NOT IN ('Delivery', 'Return', 'Lost'))
    UNION ALL SELECT 9, 'order_delivery_date >= order_pickup_date', 'error',
           (SELECT COUNT(*) FROM orders WHERE order_delivery_date < order_pickup_date)
    UNION ALL SELECT 10, 'log_update_time >= log_creation_time', 'error',
           (SELECT COUNT(*) FROM order_logs WHERE log_update_time < log_creation_time)
    UNION ALL SELECT 11, 'Every order has at least one log', 'error',
           (SELECT COUNT(*) FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_logs l WHERE l.order_id = o.order_id))
    UNION ALL SELECT 12, 'order_pickup_date equals the Picked log time', 'info',
           (SELECT COUNT(*) FROM orders o WHERE o.order_pickup_date IS DISTINCT FROM
               (SELECT MIN(l.log_creation_time) FROM order_logs l WHERE l.order_id = o.order_id AND l.current_status = 'Picked'))
    UNION ALL SELECT 13, 'order_delivery_date equals the last log time', 'info',
           (SELECT COUNT(*) FROM orders o WHERE o.order_delivery_date IS DISTINCT FROM
               (SELECT MAX(l.log_creation_time) FROM order_logs l WHERE l.order_id = o.order_id))
    UNION ALL SELECT 14, 'order_status equals the last log status', 'info',
           (SELECT COUNT(*) FROM orders o WHERE o.order_status IS DISTINCT FROM
               (SELECT l.current_status FROM order_logs l WHERE l.order_id = o.order_id
                ORDER BY l.log_creation_time DESC, l.id DESC LIMIT 1))
    UNION ALL SELECT 15, 'Customer address has 3 parts (area, zone, city)', 'info',
           (SELECT COUNT(*) FROM customers WHERE array_length(string_to_array(address, ','), 1) IS DISTINCT FROM 3)
    UNION ALL SELECT 16, 'At most one City Change log per order', 'info',
           (SELECT COUNT(*) FROM (SELECT order_id FROM order_logs WHERE description ILIKE '%city change%'
                                  GROUP BY order_id HAVING COUNT(*) > 1) x)
    UNION ALL SELECT 17, 'City Change "to" city equals orders.delivery_city', 'info',
           (SELECT COUNT(*) FROM vw_city_change_events e JOIN orders o USING (order_id) WHERE e.to_city <> o.delivery_city)
    UNION ALL SELECT 18, 'Orders picked up on/after the rider joined', 'info',
           (SELECT COUNT(*) FROM orders o JOIN delivery_men d ON d.id = o.delivery_man_id
            WHERE o.order_pickup_date < d.joining_date)
    UNION ALL SELECT 19, 'vw_order_facts: one row per order', 'error',
           (SELECT COUNT(*) - COUNT(DISTINCT order_id) FROM vw_order_facts)
) checks
ORDER BY n
