-- =====================================================================
-- Q1. Delivery success rate, daily average return ratio, SLA breaches
-- Assumptions (documented, not given by the assessment):
--  * Success = order_status = 'Delivery'. Return and Lost are not successes.
--    Every order in the data is closed, so the denominator is all orders.
--  * An order is dated by order_delivery_date (the day its final outcome
--    happened). Daily return ratio = returns / all orders closed that day.
--    The daily average is the simple mean over days with >= 1 order.
--  * Aging = order_delivery_date - order_pickup_date (the SLA clock starts
--    when the carrier takes custody). SLA = 24h when pickup_city =
--    delivery_city, otherwise 48h. delivery_city is the final city.
--  * Breach = aging strictly greater than the SLA. The SLA is applied to
--    every order: a Return or Lost order whose closure took longer than the
--    SLA is counted as a breach (Q1d shows the split by final status).
-- =====================================================================

-- @part: q1a | Overall delivery success rate
SELECT COUNT(*)                                                     AS total_orders,
       COUNT(*) FILTER (WHERE order_status = 'Delivery')            AS delivered_orders,
       ROUND(100.0 * COUNT(*) FILTER (WHERE order_status = 'Delivery')
             / NULLIF(COUNT(*), 0), 2)                              AS delivery_success_rate_pct
FROM orders;

-- @part: q1b | Daily average return ratio
WITH daily AS (
    SELECT order_delivery_date::date                                AS closure_day,
           COUNT(*)                                                 AS orders_closed,
           COUNT(*) FILTER (WHERE order_status = 'Return')          AS returned
    FROM orders
    GROUP BY 1
)
SELECT COUNT(*)                                                     AS days_with_orders,
       MIN(closure_day)                                             AS first_day,
       MAX(closure_day)                                             AS last_day,
       ROUND(100.0 * AVG(returned::numeric / NULLIF(orders_closed, 0)), 2) AS daily_avg_return_ratio_pct,
       ROUND(100.0 * SUM(returned) / NULLIF(SUM(orders_closed), 0), 2)     AS overall_return_rate_pct
FROM daily;

-- @part: q1b_daily | Return ratio for each day
SELECT order_delivery_date::date                                    AS closure_day,
       COUNT(*)                                                     AS orders_closed,
       COUNT(*) FILTER (WHERE order_status = 'Return')              AS returned,
       ROUND(100.0 * COUNT(*) FILTER (WHERE order_status = 'Return') / COUNT(*), 2) AS return_ratio_pct
FROM orders
GROUP BY 1
ORDER BY 1;

-- @part: q1c | SLA breach count by route type
SELECT COALESCE(route_type, 'All orders')                           AS route_type,
       COUNT(*)                                                     AS orders,
       COUNT(*) FILTER (WHERE breached)                             AS sla_breached,
       ROUND(100.0 * COUNT(*) FILTER (WHERE breached) / COUNT(*), 2) AS sla_breach_rate_pct
FROM (
    SELECT CASE WHEN pickup_city = delivery_city THEN 'Same City (24h)' ELSE 'Outside City (48h)' END AS route_type,
           (order_delivery_date - order_pickup_date) >
           CASE WHEN pickup_city = delivery_city THEN INTERVAL '24 hours' ELSE INTERVAL '48 hours' END AS breached
    FROM orders
) t
GROUP BY ROLLUP (route_type)
ORDER BY GROUPING(route_type), route_type;

-- @part: q1d | SLA breaches by final status (effect of the Return/Lost assumption)
SELECT order_status                                                 AS final_status,
       COUNT(*)                                                     AS orders,
       COUNT(*) FILTER (WHERE (order_delivery_date - order_pickup_date) >
             CASE WHEN pickup_city = delivery_city THEN INTERVAL '24 hours' ELSE INTERVAL '48 hours' END)
                                                                    AS sla_breached
FROM orders
GROUP BY order_status
ORDER BY orders DESC;
