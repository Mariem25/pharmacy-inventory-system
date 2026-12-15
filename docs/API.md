# API reference

Base URL in development: `http://localhost:4000` (the React dev server forwards `/api/...` to it).

- Requests and responses are JSON.
- Login puts a JWT in an httpOnly cookie named `token`. The browser sends it back automatically.
- **Every route checks the role on the server**, except register, login and logout. The check is the `allow(...)` call at the start of each route in `server/src/routes/`.

Role shorthand used below: **All** = customer, cashier, pharmacist, admin. **Staff** = cashier, pharmacist, admin. **Ph/Ad** = pharmacist, admin.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "INSUFFICIENT_STOCK", "message": "Not enough stock: 2 available, 5 requested.", "details": { } } }
```

Messages are in English. For validation errors, `details_i18n` gives each field's sentence as a template with its values, for example `{ "password": { "template": "Must be at least {min} characters.", "vars": { "min": 8 } } }`, so the browser can show it in French or Arabic.

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input is wrong. `details` maps each field to what to fix. |
| 401 | `NOT_LOGGED_IN` | No cookie, or the token is expired or was changed. |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password (same message for both). |
| 429 | `TOO_MANY_ATTEMPTS` | 5 wrong passwords for this email or from this IP address in the last 15 minutes. The `Retry-After` header gives the seconds to wait; `message_i18n` carries the translatable sentence. |
| 403 | `FORBIDDEN` | Logged in, but the role may not do this. |
| 403 | `WRONG_ROLE` | Login with a role chosen on the login page that is not the account's role. No cookie is set. |
| 404 | `NOT_FOUND` | The thing does not exist, or belongs to another customer. |
| 409 | `INSUFFICIENT_STOCK` | Not enough available stock to sell, order or reserve. |
| 409 | `INVALID_TRANSITION` | The order (or purchase order) cannot go to that state from where it is. |
| 402 | `DEPOSIT_REQUIRED` | Checkout without `deposit_confirmed: true`. |
| 400 | `INVALID_FILE` | The uploaded picture is not a JPG, PNG or WebP, or is over 2 MB. |
| 409 | `DELIVERY_NOT_ALLOWED` | Delivery chosen for a cart with a prescription-only item. |
| 409 | `WRONG_FULFILLMENT` | A pickup step on a delivery order, or the reverse. |
| 409 | `PRESCRIPTION_NOT_CHECKED` | Pickup of an order with a prescription-only item without `prescription_checked: true`. |
| 409 | `DUPLICATE_BATCH` | That batch number already exists for the product. |
| 409 | `EMAIL_TAKEN` | An account with this email exists. |
| 409 | `PHONE_TAKEN` | An account with this phone number exists. |
| 409 | `PRODUCT_INACTIVE` | The product was deactivated. |
| 409 | `CANNOT_CHANGE_OWN_ROLE` | An admin tried to change their own role. |
| 500 | `SERVER_ERROR` | A bug or database problem. Details are logged on the server only. |

## Auth and profile

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | public | Create a customer account and log in. Body: `name, email, password, phone, date_of_birth, address` (phone unique, 18 or older), `language?` (`en`, `fr`, `ar`). The role is always `customer`. |
| POST | `/api/auth/login` | public | Log in. Body: `email, password, role?`. Sets the cookie. With `role` (the one chosen on the login page), the password is checked first, then an account of another role is refused with 403 `WRONG_ROLE`. |
| POST | `/api/auth/logout` | public | Clear the cookie. |
| GET | `/api/auth/me` | All | The logged-in user. Called when the React app starts. |
| PUT | `/api/auth/profile` | All | Edit own `name`, `phone`, `date_of_birth`, `address` (the last three required for customers, optional for staff). |
| PUT | `/api/auth/language` | All | Save the interface language. Body: `language` (`en`, `fr` or `ar`). Returned as `user.language` by login and `/me`. |
| PUT | `/api/auth/password` | All | Change own password. Body: `current_password, new_password`. |

## Catalog and products

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/categories` | public | Categories with `product_count` (active products), plus `total_products`. Used by the category tiles (also on the public home page), the filter and the product form. Names and counts only. |
| GET | `/api/products` | All | Search and list. Query: `search, category_id, page, page_size, include_inactive`. Customers get `in_stock` only; staff also get `on_hand, reserved, available`. |
| GET | `/api/products/:id` | All | One product (same fields as above). |
| POST | `/api/products` | Ph/Ad | Add a product. |
| PUT | `/api/products/:id` | Ph/Ad | Edit a product (`is_active: true` reactivates it). |
| POST | `/api/products/:id/image` | Ph/Ad | Upload or replace the photo. `multipart/form-data`, field `image` (JPG, PNG or WebP, max 2 MB). |
| DELETE | `/api/products/:id/image` | Ph/Ad | Remove the photo. |
| GET | `/api/product-images/<file>` | public | The photo files themselves (no login: they are pictures of boxes). Products return the address as `image_url`, or `null`. |
| DELETE | `/api/products/:id` | Ph/Ad | Deactivate a product. The row is kept because old sales point at it. |

## Batches and stock

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/products/:id/batches` | Ph/Ad | All batches of a product, earliest expiry first. |
| POST | `/api/products/:id/batches` | Ph/Ad | Receive a delivery. Body: `supplier_id, batch_number, quantity, expiry_date, purchase_cost`. |
| POST | `/api/batches/:id/adjust` | Ph/Ad | Write off or correct a batch. Body: `quantity_change` (negative to remove), `reason`. Recorded in `stock_adjustments`. |
| GET | `/api/alerts` | Ph/Ad | Three lists: `low_stock`, `expiring` (within 30 days), `expired`. |
| GET | `/api/dashboard` | Staff | Counts for the dashboard and the sidebar badges: alerts, orders by state, today's sales. |

## Point of sale

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/api/sales` | Staff | Record an in-store sale. Body: `payment_method` (`cash` or `card`), `items: [{ product_id, quantity }]`. Prices come from the database. Stock is deducted FEFO in one transaction. |
| GET | `/api/sales/:id` | Staff | One sale with the batch each line came from. |

## Customer orders

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/orders/checkout-info` | customer | The rules the cart displays: `deposit_amount`, `delivery_fee`, `pickup_window_hours`, `payment_mode` (`demo`). |
| POST | `/api/orders` | customer | Checkout. Body: `items: [{ product_id, quantity }]`, `pickup_name`, `pickup_phone` (who will collect or receive), `fulfillment` (`pickup` or `delivery`, default pickup), `delivery_address` (required for delivery), `deposit_confirmed` (the click on "Pay deposit (demo)"; no card data). Takes the deposit. Checks availability, reserves nothing. No prescription is uploaded. |
| GET | `/api/orders/mine` | customer | The customer's own orders with status and rejection reason. |
| GET | `/api/orders` | Staff | The order queue. Query: `status`. |
| GET | `/api/orders/:id` | All | One order. A customer can only open their own. |
| POST | `/api/orders/:id/approve` | Ph/Ad | Pending → Approved. Re-checks stock and reserves it atomically. |
| POST | `/api/orders/:id/reject` | Ph/Ad | Pending → Rejected. Body: `reason` (required). Refunds the deposit. |
| POST | `/api/orders/:id/ready` | Staff | Approved → Ready. |
| POST | `/api/orders/:id/out-for-delivery` | Staff | Ready → Out for delivery (delivery orders only). |
| POST | `/api/orders/:id/delivered` | Staff | Out for delivery → Delivered. Cash on delivery: runs FEFO, creates the sale with `delivery_fee`, releases the reservation, deducts the deposit. |
| POST | `/api/orders/:id/complete` | Staff | Ready → Completed (pickup orders only). Body: `payment_method`, `prescription_checked` (must be `true` if the order has a prescription-only item). Runs FEFO, creates the sale (`total`, `deposit_deducted`, `amount_due`), releases the reservation, marks the deposit deducted. |
| POST | `/api/orders/:id/cancel` | All | Pending, Approved or Ready → Cancelled; Out for delivery → Cancelled by staff only. A customer can only cancel their own order. Releases the reservation if there was one and refunds the deposit. |

Orders also carry `fulfillment`, `delivery_address`, `delivery_fee`, `grand_total` (goods + fee), `deposit_amount`, `deposit_status` (`paid`, `deducted`, `refunded`, `forfeited`), `amount_due` and, once ready, `pickup_deadline`. There is no route for Ready → Not collected: the server does it itself 48 hours after an order became ready (at start-up and every hour).

## Suppliers and purchase orders

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/suppliers` | Ph/Ad | List suppliers. |
| POST | `/api/suppliers` | Ph/Ad | Add a supplier. Body: `name, phone?, email?, address?`. |
| PUT | `/api/suppliers/:id` | Ph/Ad | Edit a supplier. |
| GET | `/api/purchase-orders` | Ph/Ad | List purchase orders with their lines and total cost. |
| POST | `/api/purchase-orders` | Ph/Ad | Create a draft. Body: `supplier_id, items: [{ product_id, quantity, unit_cost }]`. |
| POST | `/api/purchase-orders/:id/send` | Ph/Ad | Draft → Sent. |
| POST | `/api/purchase-orders/:id/receive` | Ph/Ad | Sent → Received. Body: `items: [{ product_id, batch_number, expiry_date }]`. Creates one batch per line. |

## Users (admin)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/users` | admin | List all accounts. |
| POST | `/api/users` | admin | Create a staff account. Body: `name, email, password, role` (cashier, pharmacist or admin), `phone?`. |
| PUT | `/api/users/:id/role` | admin | Change a user's role. Not allowed on your own account. |

## Repeat orders

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/recurring-orders` | customer | Own repeat orders with their items. |
| POST | `/api/recurring-orders` | customer | Create. Body: `items: [{ product_id, quantity }]`, `frequency` (`weekly` or `every_4_weeks`), `start_date` (today or later), `pickup_name`, `pickup_phone`. |
| PUT | `/api/recurring-orders/:id` | customer | Edit (same body; `start_date` becomes the next order date). |
| POST | `/api/recurring-orders/:id/pause` | customer | Active → Paused. |
| POST | `/api/recurring-orders/:id/resume` | customer | Paused → Active. |
| POST | `/api/recurring-orders/:id/cancel` | customer | Active or Paused → Cancelled (final). |

No route creates the orders: the server does it on each due date (at start-up and every hour). Those orders carry `recurring_order_id`.

## Waiting list

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/api/waiting-list` | customer | "Notify me when available". Body: `product_id`. Refused if the product is in stock (`PRODUCT_IN_STOCK`) or already requested (`ALREADY_WAITING`). |
| GET | `/api/waiting-list/mine` | customer | Own entries with `back_in_stock`. |
| GET | `/api/waiting-list/to-call` | Ph/Ad | Customers to phone, oldest request first, with name and phone. |
| POST | `/api/waiting-list/:id/called` | Ph/Ad | Mark the customer as called. |

Receiving a batch (`POST /api/products/:id/batches` or a purchase order) turns that product's waiting entries into "to call". `GET /api/dashboard` includes `to_call_count`.

## Pharmacy info

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/pharmacy` | public | Shown on the public home page and `/pharmacy`. `pharmacy` (name, phone, email, address, latitude, longitude, hours_note) and `hours` (7 days: is_open, opens_at, closes_at, is_on_duty; 1 = Monday). |
| PUT | `/api/pharmacy` | admin | Save all of it at once. Coordinates must be valid, each open day needs `closes_at` after `opens_at`, and all 7 days must be sent. |

## Reports

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/reports/sales` | Ph/Ad | Sales count and total per period. Query: `group` (`day` or `week`), `days` (default 30). |
| GET | `/api/reports/top-products` | Ph/Ad | The 10 best-selling products by boxes sold. Query: `days`. |
| GET | `/api/reports/expiring-value` | Ph/Ad | Purchase value of stock expiring within 30 days and of expired stock, with the batches. |

## Owner area (Change 17)

All `/api/owner/...` routes are **admin only** (the admin is the owner); every other role gets 403. Salaries appear only here.

**Period filter.** Every owner page accepts `period` = `this_week`, `this_month` (default), `last_month`, `last_3_months` or `custom` with `from` and `to` (`YYYY-MM-DD`, at most 731 days). Answers include `period` (`from`, `to`, `days`) and the previous period of the same length (`prev_from`, `prev_to`). A change is a percentage, or `null` when the previous value was 0.

**Definitions.** Revenue = value of the goods sold (`sales.total`), in store and online; delivery fees are counted apart. Gross margin = Σ quantity × (unit price − purchase cost of the batch the box came from). Average basket = revenue ÷ sales. Channel: a sale without an order is *in store*, otherwise the order's *pickup* or *delivery*. Stock value = boxes on the shelf × purchase cost, today. Forfeited deposits = deposits of orders that became *not collected* in the period.

### Overview and sales

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/owner/overview` | Key numbers with the previous period and the change (`kpis`), stock value and value expiring in 30 days, revenue per day (per week above 62 days), revenue by category and by channel, top 5 and 5 slowest products, low-stock and expiring alerts, next meetings. |
| GET | `/api/owner/sales` | Revenue and margin over time, by category, product, payment method, channel and employee; busiest weekdays (0 = Monday) and hours. |
| GET | `/api/owner/sales/list` | The sales of the period, 25 a page. Filters: `channel`, `payment_method`, `cashier_id`, `page`. |
| GET | `/api/owner/sales/:id` | One sale: its lines with the batch each box came from (number, expiry, purchase cost, margin). |

### Employees and shifts

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/owner/employees` | Staff accounts with phone, hire date, status (`active`, `on_leave`, `left`) and monthly salary. |
| POST | `/api/owner/employees` | Hire: `name, email, password, role` (cashier, pharmacist, admin), `phone, hire_date, monthly_salary?, employment_status?`. 409 `EMAIL_TAKEN` / `PHONE_TAKEN`. |
| GET | `/api/owner/employees/:id` | One employee. |
| PUT | `/api/owner/employees/:id` | Edit the same fields (no password). Status `left` deactivates the account: its open session gets 401 and login answers 403 `ACCOUNT_DEACTIVATED`. Accounts are never deleted. The owner cannot change their own role or status (409 `CANNOT_CHANGE_OWN_ROLE`). |
| GET | `/api/owner/employees/:id/performance` | For the period and the previous one: sales, revenue, average basket (cashiers); orders approved and rejected, average approval time in minutes, batches received, write-offs and their value (pharmacists); shifts worked. |
| GET | `/api/owner/shifts?week=YYYY-MM-DD` | The shifts of the week starting that Monday, and the staff list. |
| POST | `/api/owner/shifts` | `user_id, shift_date, shift_type` (`morning` 08:00–14:00, `afternoon` 14:00–20:00, `night_duty` 20:00–08:00). 409 `SHIFT_EXISTS`, 409 `EMPLOYEE_LEFT`. |
| DELETE | `/api/owner/shifts/:id` | Remove a shift. |
| GET | `/api/me/shifts` | **Staff**: your own shifts for the next 14 days. |

### Reviews

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/api/orders/:id/review` | customer | `rating` (1–5), `comment?` (1000 characters). Only your own order (404 otherwise), only once it is completed or delivered (409 `NOT_REVIEWABLE`), only once (409 `ALREADY_REVIEWED`). |
| GET | `/api/pharmacy/reviews` | All | Average and count of visible reviews, and the 6 latest with a comment. The author is shown as first name and initial. |
| GET | `/api/owner/reviews` | admin | Average, count and hidden count with the previous period, stars 5→1, average per month (last 12 months), the list. Filters: `rating`, `channel`. |
| PUT | `/api/owner/reviews/:id/reply` | admin | `reply` (public, shown under the review; empty removes it). |
| PUT | `/api/owner/reviews/:id/hidden` | admin | `hidden` true/false. A hidden review is left out of every average and of the public list. |

### Meetings

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/owner/meetings?from&to` | admin | Meetings between two dates with the invites and answers. |
| POST | `/api/owner/meetings` | admin | `title, date, time` (HH:MM), `duration_minutes` (5–600), `location?` (place or online link), `agenda?`, `invited_ids` (current staff only). |
| PUT | `/api/owner/meetings/:id` | admin | Same body. People still invited keep their answer. |
| POST | `/api/owner/meetings/:id/cancel` | admin | 409 if already cancelled. |
| PUT | `/api/owner/meetings/:id/notes` | admin | `notes`, only once the meeting has started (409 `MEETING_NOT_HELD`). |
| GET | `/api/me/meetings` | Staff | Your upcoming meetings and your answer. |
| PUT | `/api/me/meetings/:id/response` | Staff | `response`: `attending` or `declined`. 404 if not invited, 409 `MEETING_CLOSED` if past or cancelled. |

### Printable reports

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/owner/reports` | The reports generated so far: type, period, date, who generated it. |
| POST | `/api/owner/reports` | `report_type` (`sales`, `stock`, `employees`, `customers`, `deliveries`, `reviews`), `period_type` (`weekly` with a Monday, `monthly` with the 1st), `period_start`. The server computes the report and stores it as a JSON snapshot; 201 with its id. |
| GET | `/api/owner/reports/:id` | A stored report, exactly as generated (it does not change if the data changes later). Sections hold numbers with their keys, tables with column keys and rows, and the chart to draw; the page translates the keys. |
