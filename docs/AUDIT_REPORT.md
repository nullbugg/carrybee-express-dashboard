# Dataset Audit Report

Generated 2026-12-02 17:45 by `python -m database.audit` from the four source workbooks in `data/`. The files are read only; nothing is changed.

## 1. Row and column counts

| dataset | rows | columns | file |
|---|---|---|---|
| customers | 180 | 3 | customers.xlsx |
| delivery_men | 48 | 4 | delivery_men.xlsx |
| orders | 700 | 8 | orders.xlsx |
| order_logs | 4052 | 7 | order_logs.xlsx |

## 2. Data types

| dataset | column | pandas dtype |
|---|---|---|
| customers | id | int64 |
| customers | name | object |
| customers | address | object |
| delivery_men | id | int64 |
| delivery_men | name | object |
| delivery_men | working_area | object |
| delivery_men | joining_date | datetime64[ns] |
| orders | order_id | int64 |
| orders | order_status | object |
| orders | customer_id | int64 |
| orders | delivery_man_id | int64 |
| orders | pickup_city | object |
| orders | delivery_city | object |
| orders | order_pickup_date | datetime64[ns] |
| orders | order_delivery_date | datetime64[ns] |
| order_logs | id | int64 |
| order_logs | order_id | int64 |
| order_logs | current_status | object |
| order_logs | description | object |
| order_logs | city | object |
| order_logs | log_creation_time | datetime64[ns] |
| order_logs | log_update_time | datetime64[ns] |

## 3. Missing values and duplicates

| dataset | missing cells | duplicate rows | duplicate primary keys |
|---|---|---|---|
| customers | 0 | 0 | 0 |
| delivery_men | 0 | 0 | 0 |
| orders | 0 | 0 | 0 |
| order_logs | 0 | 0 | 0 |

## 4. Validation checks

| result | check | detail | sample ids |
|---|---|---|---|
| PASS | customers: expected columns present | OK | – |
| PASS | delivery_men: expected columns present | OK | – |
| PASS | orders: expected columns present | OK | – |
| PASS | order_logs: expected columns present | OK | – |
| PASS | customers: no missing or blank values | 0 missing/blank cells | – |
| PASS | delivery_men: no missing or blank values | 0 missing/blank cells | – |
| PASS | orders: no missing or blank values | 0 missing/blank cells | – |
| PASS | order_logs: no missing or blank values | 0 missing/blank cells | – |
| PASS | customers: no duplicate rows | 0 duplicate rows | – |
| PASS | customers: primary key `id` unique and not null | 0 duplicated keys | – |
| PASS | delivery_men: no duplicate rows | 0 duplicate rows | – |
| PASS | delivery_men: primary key `id` unique and not null | 0 duplicated keys | – |
| PASS | orders: no duplicate rows | 0 duplicate rows | – |
| PASS | orders: primary key `order_id` unique and not null | 0 duplicated keys | – |
| PASS | order_logs: no duplicate rows | 0 duplicate rows | – |
| PASS | order_logs: primary key `id` unique and not null | 0 duplicated keys | – |
| PASS | delivery_men.joining_date: valid timestamps | dtype=datetime64[ns], range 2025-12-05 09:00:00 → 2026-04-03 09:00:00 | – |
| PASS | orders.order_pickup_date: valid timestamps | dtype=datetime64[ns], range 2026-03-01 09:20:46 → 2026-04-17 17:51:09 | – |
| PASS | orders.order_delivery_date: valid timestamps | dtype=datetime64[ns], range 2026-03-02 11:27:25 → 2026-04-21 05:16:38 | – |
| PASS | order_logs.log_creation_time: valid timestamps | dtype=datetime64[ns], range 2026-03-01 07:19:25 → 2026-04-21 05:16:38 | – |
| PASS | order_logs.log_update_time: valid timestamps | dtype=datetime64[ns], range 2026-03-01 07:26:25 → 2026-04-21 05:21:38 | – |
| PASS | orders.customer_id → customers.id | 0 orphan values | – |
| PASS | orders.delivery_man_id → delivery_men.id | 0 orphan values | – |
| PASS | order_logs.order_id → orders.order_id | 0 orphan values | – |
| PASS | orders.order_status in {Delivery, Return, Lost} | OK | – |
| PASS | orders: order_delivery_date >= order_pickup_date | 0 orders violate | – |
| PASS | order_logs: log_update_time >= log_creation_time | 0 logs violate | – |
| NOTE | orders: picked up on/after the rider's joining_date | 22 orders picked up before the rider joined | 4000055, 4000137, 4000147, 4000172, 4000242, 4000244, 4000251, 4000289, 4000290, 4000353 |
| PASS | customers.address has 3 parts 'area, zone, city' | 0 malformed addresses | – |
| PASS | order_pickup_date equals the 'Picked' log time | 700/700 orders match | – |
| PASS | order_delivery_date equals the last log time | 700/700 orders match | – |
| PASS | order_status equals the last log status | 700/700 orders match | – |
| PASS | every order has at least one log | 0 orders without logs | – |

## 5. Date ranges

| column | min | max |
|---|---|---|
| delivery_men.joining_date | 2025-12-05 09:00:00 | 2026-04-03 09:00:00 |
| orders.order_pickup_date | 2026-03-01 09:20:46 | 2026-04-17 17:51:09 |
| orders.order_delivery_date | 2026-03-02 11:27:25 | 2026-04-21 05:16:38 |
| order_logs.log_creation_time | 2026-03-01 07:19:25 | 2026-04-21 05:16:38 |

## 6. Status distribution

| order_status | orders | share |
|---|---|---|
| Delivery | 473 | 67.57% |
| Return | 188 | 26.86% |
| Lost | 39 | 5.57% |

Log statuses (`order_logs.current_status`; these are events, not orders):

| current_status | log rows |
|---|---|
| On the way to delivery | 865 |
| In Transit | 811 |
| Picked | 700 |
| Created | 700 |
| Delivery | 473 |
| Hold | 276 |
| Return | 188 |
| Lost | 39 |

## 7. City distribution

| city | pickup orders | delivery orders | registered customers | delivery men (working_area) |
|---|---|---|---|---|
| Barishal | 36 | 33 | 9 | 4 |
| Bogura | 34 | 36 | 8 | 4 |
| Chattogram | 74 | 60 | 17 | 4 |
| Cumilla | 57 | 51 | 9 | 4 |
| Dhaka | 104 | 114 | 36 | 4 |
| Feni | 31 | 23 | 7 | 4 |
| Gazipur | 56 | 44 | 18 | 4 |
| Khulna | 52 | 50 | 15 | 4 |
| Mymensingh | 63 | 60 | 16 | 4 |
| Narayanganj | 59 | 38 | 11 | 4 |
| Rajshahi | 54 | 57 | 13 | 4 |
| Sylhet | 80 | 134 | 21 | 4 |

12 cities appear in orders. Same-city orders: 305; outside-city: 395.

## 8. Customer address structure

All 180 addresses split into [3] comma-separated part(s). Malformed (not exactly 3 non-empty parts): 0. Customers with at least one order: 150 of 180.

## 9. City Change events

* Hold log rows: 276, of which City Change: 111; the rest are `On hold - Customer Unreachable`.
* City Change log rows: 111; distinct orders: 111.
* Orders with more than one City Change log: 0.
* Unparseable City Change descriptions: 0.
* `orders.delivery_city` equals the City Change *to* city for 111 / 111 orders (it is the final city).

| reason | orders |
|---|---|
| Customer Provided wrong address | 48 |
| Customer Requested Address Change | 36 |
| border area | 17 |
| unknown | 10 |

Final status of City Change orders:

| order_status | orders |
|---|---|
| Delivery | 76 |
| Return | 26 |
| Lost | 9 |

## 10. Issues and resolutions

* **orders: picked up on/after the rider's joining_date** — 22 orders picked up before the rider joined. Reported for information; data loaded unchanged.
