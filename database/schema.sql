-- =====================================================================
-- schema.sql  —  all tables for the pharmacy app.
--
-- Loaded as pharmacy_app (never root) into `pharmacy`, and by the tests
-- into `pharmacy_test`. There is deliberately no "USE ..." line here, so
-- the same file works for both databases.
--
-- WARNING: this drops and recreates every table. All data is lost.
-- =====================================================================

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS
  recurring_order_items, waiting_list, stock_adjustments, sale_items, sales, order_items, orders,
  purchase_order_items, purchase_orders, batches, products,
  recurring_orders, suppliers, categories, shifts, users, opening_hours, pharmacy_info,
  reviews, meeting_invites, meetings, generated_reports;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- users: everyone who can log in. The role decides what they may do.
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,          -- bcrypt hash, never the password
  role          ENUM('customer', 'cashier', 'pharmacist', 'admin') NOT NULL DEFAULT 'customer',
  phone         VARCHAR(30)  NULL,              -- digits only with optional +; one account per number
  date_of_birth DATE         NULL,              -- required for customers (must be 18 or older)
  address       VARCHAR(255) NULL,              -- required for customers
  language      ENUM('en', 'fr', 'ar') NOT NULL DEFAULT 'en', -- interface language, remembered per user
  -- Staff only (NULL for customers). Salaries are shown to the admin (owner) only.
  hire_date         DATE           NULL,
  monthly_salary    DECIMAL(10, 3) NULL,
  -- 'left' = deactivated: cannot log in. Accounts are never deleted, so history stays.
  employment_status ENUM('active', 'on_leave', 'left') NOT NULL DEFAULT 'active',
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_phone (phone),            -- NULL is allowed several times (staff without a phone)
  KEY idx_users_role_created (role, created_at),
  CONSTRAINT chk_users_salary CHECK (monthly_salary IS NULL OR monthly_salary >= 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- shifts: the weekly schedule. One row per employee, day and shift type.
-- ---------------------------------------------------------------------
CREATE TABLE shifts (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  shift_date DATE         NOT NULL,
  shift_type ENUM('morning', 'afternoon', 'night_duty') NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_shifts_person_day_type (user_id, shift_date, shift_type),
  KEY idx_shifts_date (shift_date),
  CONSTRAINT fk_shifts_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- categories: pain relief, vitamins, skin care, ...
-- ---------------------------------------------------------------------
CREATE TABLE categories (
  id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_name (name)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- products: one row per medicine.
-- There is NO stock column here. On-hand stock is the sum of the product's
-- non-expired batches. quantity_reserved counts boxes held for approved
-- pickup orders that have not been collected yet.
-- Prices are DECIMAL(10,3) because the Tunisian dinar has 3 decimals.
-- ---------------------------------------------------------------------
CREATE TABLE products (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name                  VARCHAR(150) NOT NULL,
  active_ingredient     VARCHAR(200) NOT NULL,
  dosage                VARCHAR(50)  NOT NULL,   -- e.g. '500 mg'
  form                  VARCHAR(80)  NOT NULL,   -- e.g. 'Tablet', 'Syrup 125 ml'
  description           TEXT         NULL,
  image_url             VARCHAR(255) NULL,          -- picture file name, served at /api/product-images/<name>
  category_id           INT UNSIGNED NOT NULL,
  price                 DECIMAL(10, 3) NOT NULL,
  requires_prescription TINYINT(1)   NOT NULL DEFAULT 0,
  low_stock_threshold   INT          NOT NULL DEFAULT 10,
  quantity_reserved     INT          NOT NULL DEFAULT 0,
  is_active             TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_products_name (name),
  KEY idx_products_category (category_id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories (id),
  CONSTRAINT chk_products_price     CHECK (price >= 0),
  CONSTRAINT chk_products_threshold CHECK (low_stock_threshold >= 0),
  CONSTRAINT chk_products_reserved  CHECK (quantity_reserved >= 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- suppliers: the wholesalers the pharmacy buys from.
-- ---------------------------------------------------------------------
CREATE TABLE suppliers (
  id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name    VARCHAR(150) NOT NULL,
  phone   VARCHAR(30)  NULL,
  email   VARCHAR(255) NULL,
  address VARCHAR(255) NULL,
  PRIMARY KEY (id)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- batches: one row per delivery of one product. THIS is where stock lives.
-- The same batch number cannot be entered twice for the same product.
-- The (product_id, expiry_date) index is the one FEFO uses: "this product's
-- batches, earliest expiry first".
-- ---------------------------------------------------------------------
CREATE TABLE batches (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id         INT UNSIGNED NOT NULL,
  supplier_id        INT UNSIGNED NOT NULL,
  batch_number       VARCHAR(50)  NOT NULL,
  quantity_remaining INT          NOT NULL,
  expiry_date        DATE         NOT NULL,
  purchase_cost      DECIMAL(10, 3) NOT NULL,    -- cost of ONE box
  received_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  received_by        INT UNSIGNED NULL,           -- the staff member who received it (NULL for old data)
  PRIMARY KEY (id),
  UNIQUE KEY uq_batches_product_number (product_id, batch_number),
  KEY idx_batches_received (received_by, received_at),
  KEY idx_batches_product_expiry (product_id, expiry_date),
  KEY idx_batches_expiry (expiry_date),
  CONSTRAINT fk_batches_product  FOREIGN KEY (product_id)  REFERENCES products (id),
  CONSTRAINT fk_batches_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (id),
  CONSTRAINT fk_batches_receiver FOREIGN KEY (received_by) REFERENCES users (id),
  CONSTRAINT chk_batches_quantity CHECK (quantity_remaining >= 0),
  CONSTRAINT chk_batches_cost     CHECK (purchase_cost >= 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- purchase_orders: an order the pharmacy sends TO a supplier.
-- draft -> sent -> received. Receiving creates the batches.
-- ---------------------------------------------------------------------
CREATE TABLE purchase_orders (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  supplier_id INT UNSIGNED NOT NULL,
  status      ENUM('draft', 'sent', 'received') NOT NULL DEFAULT 'draft',
  created_by  INT UNSIGNED NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  received_at DATETIME     NULL,
  PRIMARY KEY (id),
  KEY idx_po_status (status),
  CONSTRAINT fk_po_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (id),
  CONSTRAINT fk_po_user     FOREIGN KEY (created_by)  REFERENCES users (id)
) ENGINE = InnoDB;

CREATE TABLE purchase_order_items (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  purchase_order_id INT UNSIGNED NOT NULL,
  product_id        INT UNSIGNED NOT NULL,
  quantity          INT          NOT NULL,
  unit_cost         DECIMAL(10, 3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_poi_order_product (purchase_order_id, product_id),
  CONSTRAINT fk_poi_order   FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_poi_product FOREIGN KEY (product_id)        REFERENCES products (id),
  CONSTRAINT chk_poi_quantity CHECK (quantity > 0),
  CONSTRAINT chk_poi_cost     CHECK (unit_cost >= 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- recurring_orders: a "repeat order" set up by a customer. On each
-- next_run_date the server creates a normal pending order from its items
-- and moves the date forward by 7 or 28 days.
-- ---------------------------------------------------------------------
CREATE TABLE recurring_orders (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_id   INT UNSIGNED NOT NULL,
  frequency     ENUM('weekly', 'every_4_weeks') NOT NULL,
  next_run_date DATE         NOT NULL,
  status        ENUM('active', 'paused', 'cancelled') NOT NULL DEFAULT 'active',
  pickup_name   VARCHAR(100) NOT NULL,
  pickup_phone  VARCHAR(30)  NOT NULL,
  last_order_id INT UNSIGNED NULL,               -- the most recent order made from it
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_recurring_due (status, next_run_date),
  KEY idx_recurring_customer (customer_id),
  CONSTRAINT fk_recurring_customer FOREIGN KEY (customer_id) REFERENCES users (id)
) ENGINE = InnoDB;

CREATE TABLE recurring_order_items (
  recurring_order_id INT UNSIGNED NOT NULL,
  product_id         INT UNSIGNED NOT NULL,
  quantity           INT          NOT NULL,
  PRIMARY KEY (recurring_order_id, product_id),
  CONSTRAINT fk_recurring_items_order   FOREIGN KEY (recurring_order_id) REFERENCES recurring_orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_recurring_items_product FOREIGN KEY (product_id)         REFERENCES products (id),
  CONSTRAINT chk_recurring_items_quantity CHECK (quantity > 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- orders: a customer's pickup order.
-- No prescription image is stored. The customer shows the paper
-- prescription at pickup; prescription_checked_at / _by record which staff
-- member confirmed it and when (required to complete an order with an Rx item).
-- ---------------------------------------------------------------------
CREATE TABLE orders (
  id                     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_id            INT UNSIGNED NOT NULL,
  status                 ENUM('pending', 'approved', 'ready', 'completed', 'rejected', 'cancelled', 'not_collected',
                                'out_for_delivery', 'delivered')
                           NOT NULL DEFAULT 'pending',
  pickup_name            VARCHAR(100) NOT NULL,   -- the person who will collect (may differ from the customer)
  pickup_phone           VARCHAR(30)  NOT NULL,
  -- Refundable deposit taken at checkout (services/payments.js, demo mode).
  --   paid      -> the order is still open
  --   deducted  -> order collected: the deposit was taken off the amount paid
  --   refunded  -> order cancelled or rejected
  --   forfeited -> ready but not collected within 48 hours
  deposit_amount         DECIMAL(10, 3) NOT NULL,
  deposit_status         ENUM('paid', 'deducted', 'forfeited', 'refunded') NOT NULL DEFAULT 'paid',
  deposit_reference      VARCHAR(64)  NULL,       -- reference returned by the payment module
  ready_at               DATETIME     NULL,       -- when it became ready: starts the 48-hour pickup window
  recurring_order_id     INT UNSIGNED NULL,       -- set when the server made this order from a repeat order
  -- Pickup in store, or delivery (non-prescription items only, with a fee).
  -- For a delivery, pickup_name / pickup_phone are the person who receives it.
  fulfillment            ENUM('pickup', 'delivery') NOT NULL DEFAULT 'pickup',
  delivery_address       VARCHAR(255) NULL,
  delivery_fee           DECIMAL(10, 3) NOT NULL DEFAULT 0,
  out_for_delivery_at    DATETIME     NULL,
  prescription_checked_at DATETIME    NULL,
  prescription_checked_by INT UNSIGNED NULL,
  rejection_reason       VARCHAR(500) NULL,
  approved_by            INT UNSIGNED NULL,
  approved_at            DATETIME     NULL,       -- for the average approval time
  rejected_by            INT UNSIGNED NULL,
  rejected_at            DATETIME     NULL,
  created_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at           DATETIME     NULL,
  PRIMARY KEY (id),
  KEY idx_orders_status_created (status, created_at),
  KEY idx_orders_customer (customer_id, created_at),
  KEY idx_orders_created (created_at),
  KEY idx_orders_approved (approved_by, approved_at),
  CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES users (id),
  CONSTRAINT fk_orders_approver FOREIGN KEY (approved_by) REFERENCES users (id),
  CONSTRAINT fk_orders_rejecter FOREIGN KEY (rejected_by) REFERENCES users (id),
  CONSTRAINT fk_orders_rx_checker FOREIGN KEY (prescription_checked_by) REFERENCES users (id),
  CONSTRAINT fk_orders_recurring FOREIGN KEY (recurring_order_id) REFERENCES recurring_orders (id),
  CONSTRAINT chk_orders_deposit CHECK (deposit_amount >= 0),
  CONSTRAINT chk_orders_delivery_fee CHECK (delivery_fee >= 0)
) ENGINE = InnoDB;

-- Order lines point at products, not batches: the batch is only chosen
-- at pickup, when FEFO runs. unit_price is copied at checkout so a later
-- price change does not alter an existing order.
CREATE TABLE order_items (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id   INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  quantity   INT          NOT NULL,
  unit_price DECIMAL(10, 3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_order_items_order_product (order_id, product_id),
  CONSTRAINT fk_order_items_order   FOREIGN KEY (order_id)   REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products (id),
  CONSTRAINT chk_order_items_quantity CHECK (quantity > 0),
  CONSTRAINT chk_order_items_price    CHECK (unit_price >= 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- sales: every time money is taken. In-store sales have order_id NULL;
-- a completed pickup order has its order_id here (at most one sale per order).
-- ---------------------------------------------------------------------
CREATE TABLE sales (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id       INT UNSIGNED NULL,
  cashier_id     INT UNSIGNED NOT NULL,
  total          DECIMAL(10, 3) NOT NULL,           -- value of the goods
  delivery_fee   DECIMAL(10, 3) NOT NULL DEFAULT 0,   -- delivery orders only
  deposit_deducted DECIMAL(10, 3) NOT NULL DEFAULT 0, -- deposit already paid online
  -- money taken at the counter or on delivery = total + delivery_fee - deposit_deducted
  payment_method ENUM('cash', 'card') NOT NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sales_order (order_id),
  KEY idx_sales_created (created_at),
  KEY idx_sales_cashier_created (cashier_id, created_at),
  CONSTRAINT fk_sales_order   FOREIGN KEY (order_id)   REFERENCES orders (id),
  CONSTRAINT fk_sales_cashier FOREIGN KEY (cashier_id) REFERENCES users (id),
  CONSTRAINT chk_sales_total CHECK (total >= 0),
  CONSTRAINT chk_sales_deposit CHECK (deposit_deducted >= 0 AND deposit_deducted <= total + delivery_fee),
  CONSTRAINT chk_sales_delivery_fee CHECK (delivery_fee >= 0)
) ENGINE = InnoDB;

-- One row per BATCH drawn from. Selling 50 boxes that come from two
-- batches writes two rows. This is how any sold box is traced to its batch.
CREATE TABLE sale_items (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_id    INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  batch_id   INT UNSIGNED NOT NULL,
  quantity   INT          NOT NULL,
  unit_price DECIMAL(10, 3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_sale_items_sale (sale_id),
  KEY idx_sale_items_product (product_id),
  CONSTRAINT fk_sale_items_sale    FOREIGN KEY (sale_id)    REFERENCES sales (id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_items_product FOREIGN KEY (product_id) REFERENCES products (id),
  CONSTRAINT fk_sale_items_batch   FOREIGN KEY (batch_id)   REFERENCES batches (id),
  CONSTRAINT chk_sale_items_quantity CHECK (quantity > 0),
  CONSTRAINT chk_sale_items_price    CHECK (unit_price >= 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- stock_adjustments: write-offs and corrections. Stock never changes
-- outside a sale without a row here saying who did it and why.
-- quantity_change is negative for a write-off, positive for a correction up.
-- ---------------------------------------------------------------------
CREATE TABLE stock_adjustments (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id        INT UNSIGNED NOT NULL,
  quantity_change INT          NOT NULL,
  reason          VARCHAR(255) NOT NULL,
  user_id         INT UNSIGNED NOT NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_adjustments_batch (batch_id),
  KEY idx_adjustments_created (created_at),
  CONSTRAINT fk_adjustments_batch FOREIGN KEY (batch_id) REFERENCES batches (id),
  CONSTRAINT fk_adjustments_user  FOREIGN KEY (user_id)  REFERENCES users (id),
  CONSTRAINT chk_adjustments_change CHECK (quantity_change <> 0)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- waiting_list: "Notify me when available" on an out-of-stock product.
-- One row per customer and product (the UNIQUE key).
--   waiting -> to_call (a batch of the product was received)
--   to_call -> called  (a staff member phoned the customer)
-- ---------------------------------------------------------------------
CREATE TABLE waiting_list (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_id INT UNSIGNED NOT NULL,
  product_id  INT UNSIGNED NOT NULL,
  status      ENUM('waiting', 'to_call', 'called') NOT NULL DEFAULT 'waiting',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- when the customer asked
  notified_at DATETIME NULL,                                 -- when the product came back
  called_at   DATETIME NULL,
  called_by   INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_waiting_customer_product (customer_id, product_id),
  KEY idx_waiting_product_status (product_id, status),
  KEY idx_waiting_status_created (status, created_at),
  CONSTRAINT fk_waiting_customer FOREIGN KEY (customer_id) REFERENCES users (id),
  CONSTRAINT fk_waiting_product  FOREIGN KEY (product_id)  REFERENCES products (id),
  CONSTRAINT fk_waiting_caller   FOREIGN KEY (called_by)   REFERENCES users (id)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- pharmacy_info: the details shown on the "Our pharmacy" page.
-- Always exactly ONE row (id = 1); the admin edits it, nobody adds rows.
-- latitude / longitude place the marker on the map.
-- ---------------------------------------------------------------------
CREATE TABLE pharmacy_info (
  id         TINYINT UNSIGNED NOT NULL,
  name       VARCHAR(150) NOT NULL,
  phone      VARCHAR(30)  NOT NULL,
  email      VARCHAR(255) NOT NULL,
  address    VARCHAR(255) NOT NULL,
  latitude   DECIMAL(9, 6) NOT NULL,
  longitude  DECIMAL(9, 6) NOT NULL,
  hours_note VARCHAR(500) NULL,
  PRIMARY KEY (id),
  CONSTRAINT chk_pharmacy_single_row CHECK (id = 1),
  CONSTRAINT chk_pharmacy_latitude  CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT chk_pharmacy_longitude CHECK (longitude BETWEEN -180 AND 180)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- opening_hours: one row per day of the week (1 = Monday ... 7 = Sunday).
-- is_on_duty marks the days the pharmacy is "de garde".
-- ---------------------------------------------------------------------
CREATE TABLE opening_hours (
  day_of_week TINYINT UNSIGNED NOT NULL,
  is_open     TINYINT(1) NOT NULL DEFAULT 1,
  opens_at    TIME NULL,
  closes_at   TIME NULL,
  is_on_duty  TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (day_of_week),
  CONSTRAINT chk_hours_day CHECK (day_of_week BETWEEN 1 AND 7)
) ENGINE = InnoDB;

-- These rows are part of the structure: the app only ever UPDATEs them.
-- seed.sql replaces the placeholder values with the demo pharmacy.
INSERT INTO pharmacy_info (id, name, phone, email, address, latitude, longitude, hours_note) VALUES
  (1, 'Pharmacy name', '+21600000000', 'pharmacy@example.com', 'Address to fill in', 36.806500, 10.181500, NULL);

INSERT INTO opening_hours (day_of_week, is_open, opens_at, closes_at, is_on_duty) VALUES
  (1, 1, '08:00', '19:00', 0), (2, 1, '08:00', '19:00', 0), (3, 1, '08:00', '19:00', 0),
  (4, 1, '08:00', '19:00', 0), (5, 1, '08:00', '19:00', 0), (6, 1, '08:00', '13:00', 0),
  (7, 0, NULL, NULL, 0);

-- ---------------------------------------------------------------------
-- reviews: one per completed or delivered order, written by its customer.
-- The owner can reply in public or hide an abusive review (never delete).
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id    INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  rating      TINYINT      NOT NULL,
  comment     VARCHAR(1000) NULL,
  reply       VARCHAR(1000) NULL,          -- the owner's public reply
  replied_at  DATETIME     NULL,
  is_hidden   TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reviews_order (order_id),  -- once per order, enforced by the database
  KEY idx_reviews_created (created_at),
  CONSTRAINT fk_reviews_order    FOREIGN KEY (order_id)    REFERENCES orders (id),
  CONSTRAINT fk_reviews_customer FOREIGN KEY (customer_id) REFERENCES users (id),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- meetings scheduled by the owner, and who is invited.
-- ---------------------------------------------------------------------
CREATE TABLE meetings (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title            VARCHAR(150) NOT NULL,
  starts_at        DATETIME     NOT NULL,
  duration_minutes SMALLINT     NOT NULL,
  location         VARCHAR(255) NOT NULL,   -- a room, or an online link
  agenda           TEXT         NULL,
  notes            TEXT         NULL,       -- written by the owner after the meeting
  status           ENUM('scheduled', 'cancelled') NOT NULL DEFAULT 'scheduled',
  created_by       INT UNSIGNED NOT NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_meetings_starts (starts_at),
  CONSTRAINT fk_meetings_creator FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT chk_meetings_duration CHECK (duration_minutes BETWEEN 5 AND 600)
) ENGINE = InnoDB;

CREATE TABLE meeting_invites (
  meeting_id   INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  response     ENUM('pending', 'attending', 'declined') NOT NULL DEFAULT 'pending',
  responded_at DATETIME     NULL,
  PRIMARY KEY (meeting_id, user_id),
  KEY idx_invites_user (user_id),
  CONSTRAINT fk_invites_meeting FOREIGN KEY (meeting_id) REFERENCES meetings (id) ON DELETE CASCADE,
  CONSTRAINT fk_invites_user    FOREIGN KEY (user_id)    REFERENCES users (id)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------------
-- generated_reports: every report the owner generated. The numbers are kept
-- as they were at generation time (a JSON snapshot), so reopening a report
-- shows exactly what was printed, even if old data is corrected later.
-- ---------------------------------------------------------------------
CREATE TABLE generated_reports (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  report_type  ENUM('sales', 'stock', 'employees', 'customers', 'deliveries', 'reviews') NOT NULL,
  period_type  ENUM('weekly', 'monthly') NOT NULL,
  period_start DATE         NOT NULL,
  period_end   DATE         NOT NULL,
  data         JSON         NOT NULL,
  generated_by INT UNSIGNED NOT NULL,
  generated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_reports_generated (generated_at),
  CONSTRAINT fk_reports_user FOREIGN KEY (generated_by) REFERENCES users (id)
) ENGINE = InnoDB;
