-- =====================================================================
-- Q3. Customers who received at least one order in a city other than
--     their registered address city
-- Assumptions:
--  * customers.address is "area, zone, city"; registered city = 3rd part,
--    trimmed. Addresses without exactly three non-empty parts are treated
--    as malformed: excluded from the comparison and listed in Q3c.
--  * delivery_city is the order's final delivery city.
--  * "Received" = order_status = 'Delivery'. The any-outcome count is shown
--    alongside for transparency.
-- =====================================================================

-- @part: q3a | Distinct customer count
WITH cust AS (
    SELECT id,
           CASE WHEN array_length(string_to_array(address, ','), 1) = 3
                 AND btrim(split_part(address, ',', 3)) <> ''
                THEN btrim(split_part(address, ',', 3)) END          AS registered_city
    FROM customers
)
SELECT COUNT(DISTINCT o.customer_id) FILTER (WHERE o.order_status = 'Delivery') AS customers_mismatch_delivered,
       COUNT(DISTINCT o.customer_id)                                            AS customers_mismatch_any_outcome,
       COUNT(*) FILTER (WHERE o.order_status = 'Delivery')                      AS mismatched_delivered_orders
FROM orders o
JOIN cust c ON c.id = o.customer_id
WHERE c.registered_city IS NOT NULL
  AND o.delivery_city <> c.registered_city;

-- @part: q3b | Mismatched delivered orders
WITH cust AS (
    SELECT id, name,
           CASE WHEN array_length(string_to_array(address, ','), 1) = 3
                 AND btrim(split_part(address, ',', 3)) <> ''
                THEN btrim(split_part(address, ',', 3)) END          AS registered_city
    FROM customers
)
SELECT c.id              AS customer_id,
       c.name            AS customer_name,
       c.registered_city,
       o.delivery_city,
       o.order_id
FROM orders o
JOIN cust c ON c.id = o.customer_id
WHERE o.order_status = 'Delivery'
  AND c.registered_city IS NOT NULL
  AND o.delivery_city <> c.registered_city
ORDER BY c.id, o.order_id;

-- @part: q3c | Malformed addresses (reported separately)
SELECT id AS customer_id, name AS customer_name, address
FROM customers
WHERE array_length(string_to_array(address, ','), 1) IS DISTINCT FROM 3
   OR btrim(split_part(address, ',', 3)) = ''
ORDER BY id;
