-- =====================================================================
-- Q4. Top 3 delivery men per delivery city by delivered order count
-- Assumptions:
--  * Performance = number of orders with order_status = 'Delivery' that the
--    rider delivered in that delivery_city.
--  * Ties: DENSE_RANK(). Riders with the same delivered count share a rank,
--    and every rider with rank <= 3 is returned, so a city can return more
--    than three rows when there are ties. No arbitrary tie-breaker is used.
--  * Riders with zero deliveries in a city are not ranked there.
-- =====================================================================

-- @part: q4 | Top 3 delivery men per delivery city
WITH delivered AS (
    SELECT o.delivery_city,
           o.delivery_man_id,
           COUNT(*) AS delivered_order_count
    FROM orders o
    WHERE o.order_status = 'Delivery'
    GROUP BY o.delivery_city, o.delivery_man_id
),
ranked AS (
    SELECT d.*,
           DENSE_RANK() OVER (PARTITION BY d.delivery_city
                              ORDER BY d.delivered_order_count DESC) AS rank
    FROM delivered d
)
SELECT r.delivery_city,
       r.delivery_man_id,
       dm.name                AS delivery_man_name,
       r.delivered_order_count,
       r.rank
FROM ranked r
JOIN delivery_men dm ON dm.id = r.delivery_man_id
WHERE r.rank <= 3
ORDER BY r.delivery_city, r.rank, r.delivery_man_id;
