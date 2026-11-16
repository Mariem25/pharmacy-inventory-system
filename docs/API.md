# API reference

Base URL in development: `http://localhost:4000` (the React dev server forwards `/api/...` to it).

- Requests and responses are JSON, except checkout (multipart, because it can carry a file) and the prescription image.
- Login puts a JWT in an httpOnly cookie named `token`. The browser sends it back automatically.
- **Every route checks the role on the server**, except register, login and logout. The check is the `allow(...)` call at the start of each route in `server/src/routes/`.

Role shorthand used below: **All** = customer, cashier, pharmacist, admin. **Staff** = cashier, pharmacist, admin. **Ph/Ad** = pharmacist, admin.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "INSUFFICIENT_STOCK", "message": "Not enough stock: 2 available, 5 requested.", "details": { } } }
```

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input is wrong. `details` maps each field to what to fix. |
| 400 | `PRESCRIPTION_REQUIRED` | The cart has a prescription-only item and no image was uploaded. |
| 400 | `INVALID_FILE` | The upload is not a JPG, PNG or WebP, or is over 5 MB. |
| 401 | `NOT_LOGGED_IN` | No cookie, or the token is expired or was changed. |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password (same message for both). |
| 403 | `FORBIDDEN` | Logged in, but the role may not do this. |
| 404 | `NOT_FOUND` | The thing does not exist, or belongs to another customer. |
| 409 | `INSUFFICIENT_STOCK` | Not enough available stock to sell, order or reserve. |
| 409 | `INVALID_TRANSITION` | The order (or purchase order) cannot go to that state from where it is. |
| 409 | `PRESCRIPTION_NOT_VIEWED` | Approve was called before a pharmacist opened the prescription. |
| 409 | `DUPLICATE_BATCH` | That batch number already exists for the product. |
| 409 | `EMAIL_TAKEN` | An account with this email exists. |
| 409 | `PRODUCT_INACTIVE` | The product was deactivated. |
| 409 | `CANNOT_CHANGE_OWN_ROLE` | An admin tried to change their own role. |
| 500 | `SERVER_ERROR` | A bug or database problem. Details are logged on the server only. |

## Auth and profile

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | public | Create a customer account and log in. Body: `name, email, password, phone?`. The role is always `customer`. |
| POST | `/api/auth/login` | public | Log in. Body: `email, password`. Sets the cookie. |
| POST | `/api/auth/logout` | public | Clear the cookie. |
| GET | `/api/auth/me` | All | The logged-in user. Called when the React app starts. |
| PUT | `/api/auth/profile` | All | Edit own `name` and `phone`. |
| PUT | `/api/auth/password` | All | Change own password. Body: `current_password, new_password`. |

## Catalog and products

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/categories` | All | List of categories for the filter and the product form. |
| GET | `/api/products` | All | Search and list. Query: `search, category_id, page, page_size, include_inactive`. Customers get `in_stock` only; staff also get `on_hand, reserved, available`. |
| GET | `/api/products/:id` | All | One product (same fields as above). |
| POST | `/api/products` | Ph/Ad | Add a product. |
| PUT | `/api/products/:id` | Ph/Ad | Edit a product (`is_active: true` reactivates it). |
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
| POST | `/api/orders` | customer | Checkout. `multipart/form-data`: `items` (JSON text `[{ "product_id": 1, "quantity": 2 }]`) and `prescription` (image, required if any item is prescription-only). Checks availability, reserves nothing. |
| GET | `/api/orders/mine` | customer | The customer's own orders with status and rejection reason. |
| GET | `/api/orders` | Staff | The order queue. Query: `status`. |
| GET | `/api/orders/:id` | All | One order. A customer can only open their own. |
| GET | `/api/orders/:id/prescription` | customer (owner), Ph/Ad | The prescription image. When a pharmacist or admin opens it, the order is marked as viewed. |
| POST | `/api/orders/:id/approve` | Ph/Ad | Pending → Approved. Re-checks stock and reserves it atomically. |
| POST | `/api/orders/:id/reject` | Ph/Ad | Pending → Rejected. Body: `reason` (required). |
| POST | `/api/orders/:id/ready` | Staff | Approved → Ready. |
| POST | `/api/orders/:id/complete` | Staff | Ready → Completed. Body: `payment_method`. Runs FEFO, creates the sale, releases the reservation. |
| POST | `/api/orders/:id/cancel` | All | Pending, Approved or Ready → Cancelled. A customer can only cancel their own order. Releases the reservation if there was one. |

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

## Reports

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/api/reports/sales` | Ph/Ad | Sales count and total per period. Query: `group` (`day` or `week`), `days` (default 30). |
| GET | `/api/reports/top-products` | Ph/Ad | The 10 best-selling products by boxes sold. Query: `days`. |
| GET | `/api/reports/expiring-value` | Ph/Ad | Purchase value of stock expiring within 30 days and of expired stock, with the batches. |
