-- =====================================================================
-- seed.sql  —  demo data for the fictional "Pharmacie du Jasmin".
--
-- Load AFTER schema.sql. Everything here is invented: the pharmacy, the
-- staff, the customer, the suppliers. Medicine names and dosages are real
-- so the catalog looks realistic; prices are plausible TND amounts.
--
-- All dates are written relative to today (CURDATE()), so "expires in 12
-- days" is still true whenever you load the file.
--
-- Demo password for all four accounts: see README.md (the hash below is a
-- bcrypt hash of that demo password; it is not a real secret).
-- =====================================================================

-- ---------------------------------------------------------------------
-- The pharmacy itself (fictional). The coordinates point at the centre of
-- Tunis; the address is invented. Saturday is the on-duty (de garde) day.
-- ---------------------------------------------------------------------
UPDATE pharmacy_info
   SET name = 'Pharmacie du Jasmin',
       phone = '+21671000100',
       email = 'contact@jasmin.example',
       address = '5 Rue du Jasmin, 1000 Tunis (fictional address)',
       latitude = 36.806500,
       longitude = 10.181500,
       hours_note = 'On duty (de garde) days: the pharmacy stays open late for urgent prescriptions. Closed on public holidays unless on duty.'
 WHERE id = 1;

UPDATE opening_hours SET is_open = 1, opens_at = '08:00', closes_at = '19:30', is_on_duty = 0 WHERE day_of_week BETWEEN 1 AND 5;
UPDATE opening_hours SET is_open = 1, opens_at = '08:00', closes_at = '22:00', is_on_duty = 1 WHERE day_of_week = 6;
UPDATE opening_hours SET is_open = 0, opens_at = NULL,    closes_at = NULL,    is_on_duty = 0 WHERE day_of_week = 7;

-- ---------------------------------------------------------------------
-- Users: one per role
-- ---------------------------------------------------------------------
INSERT INTO users (id, name, email, password_hash, role, phone, date_of_birth, address, language, created_at) VALUES
  (1, 'Nadia Ben Salah', 'admin@jasmin.example',      '$2b$10$sgIOyYtGc.jtVAy6XAeSmOTcNMwp5tBDiY8G9eeMWzS7Dj3amKn42', 'admin',      '+21671000001', '1980-03-14', '5 Rue du Jasmin, Tunis', 'ar', NOW() - INTERVAL 90 DAY),
  (2, 'Karim Trabelsi',  'pharmacist@jasmin.example', '$2b$10$sgIOyYtGc.jtVAy6XAeSmOTcNMwp5tBDiY8G9eeMWzS7Dj3amKn42', 'pharmacist', '+21671000002', '1985-07-02', '18 Avenue de Carthage, Tunis', 'en', NOW() - INTERVAL 90 DAY),
  (3, 'Sami Gharbi',     'cashier@jasmin.example',    '$2b$10$sgIOyYtGc.jtVAy6XAeSmOTcNMwp5tBDiY8G9eeMWzS7Dj3amKn42', 'cashier',    '+21671000003', '1996-11-21', '3 Rue Ibn Khaldoun, Ariana', 'en', NOW() - INTERVAL 60 DAY),
  (4, 'Leila Mansour',   'customer@jasmin.example',   '$2b$10$sgIOyYtGc.jtVAy6XAeSmOTcNMwp5tBDiY8G9eeMWzS7Dj3amKn42', 'customer',   '+21620000004', '1992-05-09', '27 Rue de Marseille, Tunis', 'fr', NOW() - INTERVAL 30 DAY);

-- ---------------------------------------------------------------------
-- Categories
-- ---------------------------------------------------------------------
INSERT INTO categories (id, name) VALUES
  (1, 'Pain relief and fever'),
  (2, 'Cold and allergy'),
  (3, 'Digestive health'),
  (4, 'Vitamins and supplements'),
  (5, 'Skin care'),
  (6, 'Antibiotics'),
  (7, 'Heart and blood pressure'),
  (8, 'Chronic care');

-- ---------------------------------------------------------------------
-- Suppliers (fictional wholesalers)
-- ---------------------------------------------------------------------
INSERT INTO suppliers (id, name, phone, email, address) VALUES
  (1, 'Carthage Pharma Distribution', '+216 71 000 101', 'orders@carthage-pharma.example', '12 Rue des Entrepreneurs, Charguia 2, Tunis'),
  (2, 'Sahel Médical Grossiste',      '+216 73 000 202', 'commandes@sahel-medical.example', 'Zone Industrielle Sidi Abdelhamid, Sousse'),
  (3, 'Cap Bon Santé',                '+216 72 000 303', 'contact@capbon-sante.example',    '8 Avenue Habib Thameur, Nabeul');

-- ---------------------------------------------------------------------
-- Products: 20 over-the-counter, 10 prescription-only (requires_prescription = 1)
-- ---------------------------------------------------------------------
INSERT INTO products
  (id, name, active_ingredient, dosage, form, category_id, price, requires_prescription, low_stock_threshold, description) VALUES
  ( 1, 'Doliprane',          'Paracetamol',                                '500 mg',      'Tablet, box of 16',              1,  2.150, 0, 30, 'Relieves mild to moderate pain and lowers fever.'),
  ( 2, 'Doliprane',          'Paracetamol',                                '1000 mg',     'Tablet, box of 8',               1,  2.850, 0, 30, 'Relieves pain and lowers fever in adults.'),
  ( 3, 'Efferalgan',         'Paracetamol',                                '500 mg',      'Effervescent tablet, box of 16', 1,  3.400, 0, 20, 'Effervescent paracetamol for pain and fever.'),
  ( 4, 'Advil',              'Ibuprofen',                                  '200 mg',      'Coated tablet, box of 20',       1,  5.900, 0, 20, 'Anti-inflammatory for pain, fever and period pain.'),
  ( 5, 'Aspégic',            'Acetylsalicylic acid',                       '500 mg',      'Powder, 20 sachets',             1,  4.300, 0, 15, 'Aspirin powder for pain and fever.'),
  ( 6, 'Voltarène Emulgel',  'Diclofenac',                                 '1 %',         'Gel, 50 g tube',                 1,  8.750, 0, 10, 'Anti-inflammatory gel for sprains and muscle pain.'),
  ( 7, 'Zyrtec',             'Cetirizine',                                 '10 mg',       'Tablet, box of 15',              2,  7.200, 0, 15, 'Antihistamine for hay fever and hives.'),
  ( 8, 'Clarityne',          'Loratadine',                                 '10 mg',       'Tablet, box of 15',              2,  8.100, 0, 15, 'Non-drowsy antihistamine for allergy symptoms.'),
  ( 9, 'Rhinathiol',         'Carbocisteine',                              '5 %',         'Syrup, 125 ml',                  2,  4.950, 0, 10, 'Thins mucus in chesty coughs.'),
  (10, 'Strepsils Honey and Lemon', 'Amylmetacresol, dichlorobenzyl alcohol', '0.6 mg / 1.2 mg', 'Lozenge, box of 24',      2,  6.500, 0, 20, 'Lozenges for sore throat.'),
  (11, 'Smecta',             'Diosmectite',                                '3 g',         'Powder, 30 sachets',             3,  6.800, 0, 15, 'Treats acute diarrhoea and soothes stomach pain.'),
  (12, 'Gaviscon',           'Sodium alginate, sodium bicarbonate',        '500 mg / 267 mg per 10 ml', 'Oral suspension, 250 ml', 3, 9.400, 0, 10, 'Relieves heartburn and acid reflux.'),
  (13, 'Spasfon',            'Phloroglucinol',                             '80 mg',       'Coated tablet, box of 30',       3,  5.300, 0, 20, 'Relieves stomach and intestinal cramps.'),
  (14, 'Imodium',            'Loperamide',                                 '2 mg',        'Capsule, box of 20',             3,  6.100, 0, 10, 'Short-term treatment of acute diarrhoea.'),
  (15, 'Vitamine C UPSA',    'Ascorbic acid',                              '1000 mg',     'Effervescent tablet, tube of 20', 4, 5.600, 0, 20, 'Vitamin C for temporary tiredness.'),
  (16, 'Magné B6',           'Magnesium, pyridoxine',                      '48 mg / 5 mg', 'Coated tablet, box of 50',      4,  9.900, 0, 10, 'Magnesium and vitamin B6 supplement.'),
  (17, 'Supradyn Energy',    'Multivitamins and minerals',                 '—',           'Effervescent tablet, tube of 30', 4, 18.500, 0, 8, 'Daily multivitamin and mineral supplement.'),
  (18, 'Bepanthen',          'Dexpanthenol',                               '5 %',         'Ointment, 30 g tube',            5,  9.200, 0, 10, 'Protects and repairs irritated skin.'),
  (19, 'Biafine',            'Trolamine',                                  '0.67 %',      'Emulsion, 93 g tube',            5, 12.800, 0,  8, 'For first-degree burns and sunburn.'),
  (20, 'Bétadine',           'Povidone-iodine',                            '10 %',        'Skin solution, 125 ml',          5,  5.450, 0, 10, 'Antiseptic for small wounds.'),
  (21, 'Augmentin',          'Amoxicillin, clavulanic acid',               '1 g / 125 mg', 'Coated tablet, box of 16',      6, 14.300, 1, 15, 'Broad-spectrum antibiotic. Prescription only.'),
  (22, 'Clamoxyl',           'Amoxicillin',                                '500 mg',      'Capsule, box of 12',             6,  6.700, 1, 15, 'Penicillin antibiotic. Prescription only.'),
  (23, 'Zithromax',          'Azithromycin',                               '250 mg',      'Coated tablet, box of 6',        6, 15.900, 1, 10, 'Macrolide antibiotic. Prescription only.'),
  (24, 'Amlor',              'Amlodipine',                                 '5 mg',        'Capsule, box of 30',             7, 11.200, 1, 15, 'Treats high blood pressure and angina. Prescription only.'),
  (25, 'Coversyl',           'Perindopril',                                '5 mg',        'Tablet, box of 30',              7, 17.600, 1, 10, 'Treats high blood pressure. Prescription only.'),
  (26, 'Tahor',              'Atorvastatin',                               '20 mg',       'Coated tablet, box of 28',       7, 24.500, 1, 10, 'Lowers cholesterol. Prescription only.'),
  (27, 'Glucophage',         'Metformin',                                  '850 mg',      'Coated tablet, box of 30',       8,  5.800, 1, 20, 'Treats type 2 diabetes. Prescription only.'),
  (28, 'Ventoline',          'Salbutamol',                                 '100 µg / dose', 'Inhaler, 200 doses',           8,  7.300, 1, 12, 'Relieves asthma attacks. Prescription only.'),
  (29, 'Inexium',            'Esomeprazole',                               '20 mg',       'Gastro-resistant tablet, box of 14', 3, 16.400, 1, 10, 'Reduces stomach acid. Prescription only.'),
  (30, 'Levothyrox',         'Levothyroxine',                              '50 µg',       'Tablet, box of 30',              8,  4.200, 1, 15, 'Thyroid hormone replacement. Prescription only.');

-- ---------------------------------------------------------------------
-- Batches. quantity_remaining is what is on the shelf NOW (after the past
-- sales further down). The mix is deliberate, for the alerts page:
--   * expiring within 30 days: batches 3, 10, 14, 23, 31, 41, 46, 58
--   * already expired with stock left: batches 5, 16, 29, 38, 49, 62
--   * product below its threshold: Advil, Clarityne, Bepanthen, Tahor, Zithromax
--   * out of stock: Imodium (only an expired batch has boxes left)
-- Doliprane 500 mg mirrors the worked example in PLAN.md: batch A holds 40
-- boxes and expires first, batch B holds 100.
-- ---------------------------------------------------------------------
INSERT INTO batches
  (id, product_id, supplier_id, batch_number, quantity_remaining, expiry_date, purchase_cost, received_at) VALUES
  ( 1,  1, 1, 'DOL500-A',   40, CURDATE() + INTERVAL  87 DAY, 1.300, NOW() - INTERVAL 120 DAY),
  ( 2,  1, 1, 'DOL500-B',  100, CURDATE() + INTERVAL 290 DAY, 1.300, NOW() - INTERVAL  20 DAY),
  ( 3,  2, 1, 'DOL1G-2411', 12, CURDATE() + INTERVAL  20 DAY, 1.750, NOW() - INTERVAL 200 DAY),
  ( 4,  2, 1, 'DOL1G-2602', 80, CURDATE() + INTERVAL 400 DAY, 1.750, NOW() - INTERVAL  30 DAY),
  ( 5,  3, 1, 'EFF-2310',    6, CURDATE() - INTERVAL  12 DAY, 2.100, NOW() - INTERVAL 300 DAY),
  ( 6,  3, 1, 'EFF-2506',   45, CURDATE() + INTERVAL 200 DAY, 2.100, NOW() - INTERVAL  90 DAY),
  ( 7,  3, 1, 'EFF-2601',   60, CURDATE() + INTERVAL 380 DAY, 2.150, NOW() - INTERVAL  15 DAY),
  ( 8,  4, 2, 'ADV-2504',    8, CURDATE() + INTERVAL 150 DAY, 3.600, NOW() - INTERVAL 110 DAY),
  ( 9,  4, 2, 'ADV-2509',    5, CURDATE() + INTERVAL 320 DAY, 3.600, NOW() - INTERVAL  40 DAY),
  (10,  5, 1, 'ASP-2411',   25, CURDATE() + INTERVAL   9 DAY, 2.600, NOW() - INTERVAL 250 DAY),
  (11,  5, 1, 'ASP-2507',   40, CURDATE() + INTERVAL 240 DAY, 2.600, NOW() - INTERVAL  60 DAY),
  (12,  6, 2, 'VOL-2505',   18, CURDATE() + INTERVAL 180 DAY, 5.400, NOW() - INTERVAL 100 DAY),
  (13,  6, 2, 'VOL-2601',   24, CURDATE() + INTERVAL 420 DAY, 5.400, NOW() - INTERVAL  25 DAY),
  (14,  7, 2, 'ZYR-2412',   30, CURDATE() + INTERVAL  27 DAY, 4.400, NOW() - INTERVAL 220 DAY),
  (15,  7, 2, 'ZYR-2511',   50, CURDATE() + INTERVAL 365 DAY, 4.400, NOW() - INTERVAL  35 DAY),
  (16,  8, 2, 'CLA-2309',    4, CURDATE() - INTERVAL  40 DAY, 4.900, NOW() - INTERVAL 330 DAY),
  (17,  8, 2, 'CLA-2506',    9, CURDATE() + INTERVAL 210 DAY, 4.900, NOW() - INTERVAL  80 DAY),
  (18,  9, 3, 'RHI-2501',   14, CURDATE() + INTERVAL  60 DAY, 3.000, NOW() - INTERVAL 150 DAY),
  (19,  9, 3, 'RHI-2509',   30, CURDATE() + INTERVAL 300 DAY, 3.000, NOW() - INTERVAL  45 DAY),
  (20, 10, 3, 'STR-2503',   22, CURDATE() + INTERVAL 120 DAY, 3.900, NOW() - INTERVAL 130 DAY),
  (21, 10, 3, 'STR-2604',   48, CURDATE() + INTERVAL 500 DAY, 3.900, NOW() - INTERVAL  50 DAY),
  (22, 10, 3, 'STR-2608',   36, CURDATE() + INTERVAL 620 DAY, 3.950, NOW() - INTERVAL  10 DAY),
  (23, 11, 1, 'SME-2411',   10, CURDATE() + INTERVAL   5 DAY, 4.100, NOW() - INTERVAL 260 DAY),
  (24, 11, 1, 'SME-2508',   35, CURDATE() + INTERVAL 270 DAY, 4.100, NOW() - INTERVAL  55 DAY),
  (25, 12, 3, 'GAV-2502',    0, CURDATE() + INTERVAL  90 DAY, 5.700, NOW() - INTERVAL 170 DAY),
  (26, 12, 3, 'GAV-2510',   16, CURDATE() + INTERVAL 330 DAY, 5.700, NOW() - INTERVAL  40 DAY),
  (27, 13, 1, 'SPA-2504',   28, CURDATE() + INTERVAL 140 DAY, 3.200, NOW() - INTERVAL 115 DAY),
  (28, 13, 1, 'SPA-2512',   60, CURDATE() + INTERVAL 410 DAY, 3.200, NOW() - INTERVAL  30 DAY),
  (29, 14, 2, 'IMO-2310',    3, CURDATE() - INTERVAL   5 DAY, 3.700, NOW() - INTERVAL 310 DAY),
  (30, 14, 2, 'IMO-2506',    0, CURDATE() + INTERVAL 200 DAY, 3.700, NOW() - INTERVAL  95 DAY),
  (31, 15, 3, 'VTC-2411',   15, CURDATE() + INTERVAL  15 DAY, 3.400, NOW() - INTERVAL 240 DAY),
  (32, 15, 3, 'VTC-2602',   70, CURDATE() + INTERVAL 450 DAY, 3.400, NOW() - INTERVAL  20 DAY),
  (33, 16, 3, 'MAG-2507',   20, CURDATE() + INTERVAL 230 DAY, 6.000, NOW() - INTERVAL  70 DAY),
  (34, 16, 3, 'MAG-2605',   40, CURDATE() + INTERVAL 540 DAY, 6.000, NOW() - INTERVAL  15 DAY),
  (35, 17, 3, 'SUP-2503',    5, CURDATE() + INTERVAL 100 DAY, 11.500, NOW() - INTERVAL 140 DAY),
  (36, 17, 3, 'SUP-2512',   12, CURDATE() + INTERVAL 390 DAY, 11.500, NOW() - INTERVAL  30 DAY),
  (37, 18, 2, 'BEP-2502',    7, CURDATE() + INTERVAL  75 DAY, 5.600, NOW() - INTERVAL 160 DAY),
  (38, 18, 2, 'BEP-2308',    2, CURDATE() - INTERVAL  90 DAY, 5.600, NOW() - INTERVAL 380 DAY),
  (39, 19, 2, 'BIA-2508',   14, CURDATE() + INTERVAL 260 DAY, 7.900, NOW() - INTERVAL  65 DAY),
  (40, 19, 2, 'BIA-2607',   20, CURDATE() + INTERVAL 600 DAY, 7.900, NOW() - INTERVAL  12 DAY),
  (41, 20, 1, 'BET-2412',   11, CURDATE() + INTERVAL  29 DAY, 3.300, NOW() - INTERVAL 230 DAY),
  (42, 20, 1, 'BET-2610',   26, CURDATE() + INTERVAL 700 DAY, 3.300, NOW() - INTERVAL  18 DAY),
  (43, 21, 1, 'AUG-2503',   18, CURDATE() + INTERVAL 110 DAY, 8.800, NOW() - INTERVAL 125 DAY),
  (44, 21, 1, 'AUG-2510',   40, CURDATE() + INTERVAL 330 DAY, 8.800, NOW() - INTERVAL  40 DAY),
  (45, 21, 1, 'AUG-2603',   30, CURDATE() + INTERVAL 480 DAY, 8.850, NOW() - INTERVAL  10 DAY),
  (46, 22, 1, 'CLM-2412',    9, CURDATE() + INTERVAL  22 DAY, 4.100, NOW() - INTERVAL 210 DAY),
  (47, 22, 1, 'CLM-2509',   35, CURDATE() + INTERVAL 290 DAY, 4.100, NOW() - INTERVAL  50 DAY),
  (48, 23, 2, 'ZIT-2505',    1, CURDATE() + INTERVAL 160 DAY, 9.800, NOW() - INTERVAL 105 DAY),
  (49, 23, 2, 'ZIT-2310',    4, CURDATE() - INTERVAL  20 DAY, 9.800, NOW() - INTERVAL 320 DAY),
  (50, 24, 3, 'AML-2506',   22, CURDATE() + INTERVAL 190 DAY, 6.900, NOW() - INTERVAL  85 DAY),
  (51, 24, 3, 'AML-2601',   45, CURDATE() + INTERVAL 420 DAY, 6.900, NOW() - INTERVAL  22 DAY),
  (52, 25, 3, 'COV-2504',   16, CURDATE() + INTERVAL 130 DAY, 10.900, NOW() - INTERVAL 120 DAY),
  (53, 25, 3, 'COV-2511',   30, CURDATE() + INTERVAL 365 DAY, 10.900, NOW() - INTERVAL  33 DAY),
  (54, 26, 2, 'TAH-2502',    6, CURDATE() + INTERVAL  80 DAY, 15.200, NOW() - INTERVAL 155 DAY),
  (55, 26, 2, 'TAH-2510',    2, CURDATE() + INTERVAL 310 DAY, 15.200, NOW() - INTERVAL  45 DAY),
  (56, 27, 1, 'GLU-2505',   50, CURDATE() + INTERVAL 170 DAY, 3.400, NOW() - INTERVAL  95 DAY),
  (57, 27, 1, 'GLU-2604',   90, CURDATE() + INTERVAL 520 DAY, 3.400, NOW() - INTERVAL  20 DAY),
  (58, 28, 3, 'VEN-2412',   13, CURDATE() + INTERVAL  18 DAY, 4.500, NOW() - INTERVAL 225 DAY),
  (59, 28, 3, 'VEN-2509',   25, CURDATE() + INTERVAL 300 DAY, 4.500, NOW() - INTERVAL  48 DAY),
  (60, 29, 2, 'INE-2507',   19, CURDATE() + INTERVAL 220 DAY, 10.100, NOW() - INTERVAL  75 DAY),
  (61, 29, 2, 'INE-2603',   27, CURDATE() + INTERVAL 470 DAY, 10.100, NOW() - INTERVAL  14 DAY),
  (62, 30, 1, 'LEV-2311',    8, CURDATE() - INTERVAL   3 DAY, 2.500, NOW() - INTERVAL 290 DAY),
  (63, 30, 1, 'LEV-2508',   33, CURDATE() + INTERVAL 250 DAY, 2.500, NOW() - INTERVAL  62 DAY),
  (64, 30, 1, 'LEV-2602',   40, CURDATE() + INTERVAL 430 DAY, 2.500, NOW() - INTERVAL  16 DAY);

-- ---------------------------------------------------------------------
-- Purchase orders to suppliers: one in each state
-- ---------------------------------------------------------------------
INSERT INTO purchase_orders (id, supplier_id, status, created_by, created_at, received_at) VALUES
  (1, 1, 'received', 2, NOW() - INTERVAL 24 DAY, NOW() - INTERVAL 20 DAY),
  (2, 2, 'sent',     2, NOW() - INTERVAL  2 DAY, NULL),
  (3, 3, 'draft',    1, NOW() - INTERVAL  1 DAY, NULL);

INSERT INTO purchase_order_items (purchase_order_id, product_id, quantity, unit_cost) VALUES
  (1,  1, 100,  1.300),   -- became batch DOL500-B
  (1, 27,  90,  3.400),   -- became batch GLU-2604
  (2,  4,  40,  3.600),   -- restocking the low-stock items
  (2,  8,  30,  4.900),
  (2, 14,  30,  3.700),
  (3, 17,  20, 11.500);

-- ---------------------------------------------------------------------
-- Customer pickup orders, one or more in every state
-- ---------------------------------------------------------------------
INSERT INTO orders
  (id, customer_id, status, pickup_name, pickup_phone, deposit_amount, deposit_status, deposit_reference, ready_at, rejection_reason, approved_by, created_at, completed_at) VALUES
  (1,  4, 'completed', 'Leila Mansour',   '+21620000004', 4.000, 'deducted', 'DEMO-seed0001', NOW() - INTERVAL 30 HOUR, NULL, 2,    NOW() - INTERVAL 2 DAY,  NOW() - INTERVAL 1 DAY),
  (2,  4, 'pending',   'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0002', NULL, NULL, NULL, NOW() - INTERVAL 5 HOUR, NULL),
  (3,  4, 'pending',   'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0003', NULL, NULL, NULL, NOW() - INTERVAL 3 HOUR, NULL),
  (4,  4, 'approved',  'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0004', NULL, NULL, 2,    NOW() - INTERVAL 1 DAY,  NULL),
  -- Order 5 is collected by somebody else (her brother): the pickup-person demo.
  (5,  4, 'ready',     'Youssef Mansour', '+21622000055', 4.000, 'paid',     'DEMO-seed0005', NOW() - INTERVAL 20 HOUR, NULL, 2, NOW() - INTERVAL 1 DAY, NULL),
  (6,  4, 'rejected',  'Leila Mansour',   '+21620000004', 4.000, 'refunded', 'DEMO-seed0006', NULL, 'We cannot prepare this antibiotic without speaking to you first. Please call the pharmacy.', NULL, NOW() - INTERVAL 5 DAY, NULL),
  (7,  4, 'cancelled', 'Leila Mansour',   '+21620000004', 4.000, 'refunded', 'DEMO-seed0007', NULL, NULL, 2,    NOW() - INTERVAL 6 DAY,  NULL),
  (8,  4, 'pending',   'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0008', NULL, NULL, NULL, NOW() - INTERVAL 1 HOUR, NULL),
  -- Order 9 has been ready for 50 hours. The next time the server starts
  -- (or within the hour) it becomes "not collected": its box of Vitamine C
  -- is released and the deposit is forfeited. This is the no-show demo.
  (9,  4, 'ready',     'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0009', NOW() - INTERVAL 50 HOUR, NULL, 2, NOW() - INTERVAL 3 DAY, NULL),
  -- Order 10 was already closed that way last week.
  (10, 4, 'not_collected', 'Leila Mansour', '+21620000004', 4.000, 'forfeited', 'DEMO-seed0010', NOW() - INTERVAL 9 DAY, NULL, 2, NOW() - INTERVAL 10 DAY, NULL);

-- Orders 2 and 8 both ask for the single remaining box of Zithromax:
-- approve one and the other is refused (the "last box" demo).
INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
  (1, 16, 2,  9.900),
  (1, 19, 1, 12.800),
  (2, 23, 1, 15.900),
  (2,  2, 1,  2.850),
  (3, 10, 2,  6.500),
  (3, 15, 1,  5.600),
  (4, 24, 2, 11.200),
  (4, 27, 1,  5.800),
  (5, 12, 1,  9.400),
  (5, 13, 2,  5.300),
  (6, 21, 1, 14.300),
  (7, 18, 1,  9.200),
  (8, 23, 1, 15.900),
  (9, 15, 1,  5.600),
  (10, 10, 1,  6.500);

-- Stock reserved for the approved order (4) and the ready orders (5 and 9).
UPDATE products SET quantity_reserved = 2 WHERE id = 24;  -- Amlor, order 4
UPDATE products SET quantity_reserved = 1 WHERE id = 27;  -- Glucophage, order 4
UPDATE products SET quantity_reserved = 1 WHERE id = 12;  -- Gaviscon, order 5
UPDATE products SET quantity_reserved = 2 WHERE id = 13;  -- Spasfon, order 5
UPDATE products SET quantity_reserved = 1 WHERE id = 15;  -- Vitamine C, order 9 (released when it becomes "not collected")

-- ---------------------------------------------------------------------
-- Past sales. Sale 4 is the pickup of order 1; the others are in-store.
-- ---------------------------------------------------------------------
-- Sale 4: 32.600 of goods, 4.000 already paid as deposit, 28.600 taken at the counter.
INSERT INTO sales (id, order_id, cashier_id, total, deposit_deducted, payment_method, created_at) VALUES
  (1, NULL, 3, 12.200, 0,     'cash', NOW() - INTERVAL 3 DAY),
  (2, NULL, 3, 19.950, 0,     'card', NOW() - INTERVAL 2 DAY),
  (3, NULL, 2, 21.100, 0,     'cash', NOW() - INTERVAL 1 DAY),
  (4, 1,    3, 32.600, 4.000, 'cash', NOW() - INTERVAL 1 DAY),
  (5, NULL, 3, 12.150, 0,     'cash', NOW());

INSERT INTO sale_items (sale_id, product_id, batch_id, quantity, unit_price) VALUES
  (1,  2,  3, 2,  2.850),
  (1, 10, 20, 1,  6.500),
  (2,  6, 12, 1,  8.750),
  (2, 15, 31, 2,  5.600),
  (3, 21, 43, 1, 14.300),
  (3, 11, 23, 1,  6.800),
  (4, 16, 33, 2,  9.900),
  (4, 19, 39, 1, 12.800),
  (5,  7, 14, 1,  7.200),
  (5,  9, 18, 1,  4.950);

-- ---------------------------------------------------------------------
-- One past stock adjustment, so the table is not empty in the demo
-- ---------------------------------------------------------------------
INSERT INTO stock_adjustments (batch_id, quantity_change, reason, user_id, created_at) VALUES
  (30, -4, 'Damaged packaging after a water leak in the store room', 2, NOW() - INTERVAL 8 DAY);

-- ---------------------------------------------------------------------
-- Waiting list ("Notify me when available")
--   * Advil came back yesterday: the customer is already in the "to call" list.
--   * Imodium is out of stock and nobody is waiting yet: in the demo the
--     customer clicks "Notify me", then the pharmacist receives a batch.
-- ---------------------------------------------------------------------
INSERT INTO waiting_list (customer_id, product_id, status, created_at, notified_at) VALUES
  (4, 4, 'to_call', NOW() - INTERVAL 4 DAY, NOW() - INTERVAL 1 DAY);

-- ---------------------------------------------------------------------
-- Repeat orders
--   * #1 is due today: when the server starts it creates a pending order
--     (Amlor + Glucophage, both Rx) and plans the next one in 4 weeks.
--   * #2 is paused, so nothing is created from it.
-- ---------------------------------------------------------------------
INSERT INTO recurring_orders (id, customer_id, frequency, next_run_date, status, pickup_name, pickup_phone, created_at) VALUES
  (1, 4, 'every_4_weeks', CURDATE(),                  'active', 'Leila Mansour', '+21620000004', NOW() - INTERVAL 28 DAY),
  (2, 4, 'weekly',        CURDATE() + INTERVAL 3 DAY, 'paused', 'Leila Mansour', '+21620000004', NOW() - INTERVAL 10 DAY);

INSERT INTO recurring_order_items (recurring_order_id, product_id, quantity) VALUES
  (1, 24, 1),
  (1, 27, 1),
  (2, 15, 1);

-- ---------------------------------------------------------------------
-- A delivery order on the road (non-prescription items only). Staff can
-- mark it delivered: FEFO runs and the customer pays cash on delivery:
-- 12.500 of goods + 4.000 delivery fee - 4.000 deposit = 12.500 TND.
-- ---------------------------------------------------------------------
INSERT INTO orders
  (id, customer_id, status, fulfillment, delivery_address, delivery_fee, pickup_name, pickup_phone,
   deposit_amount, deposit_status, deposit_reference, ready_at, out_for_delivery_at, approved_by, created_at) VALUES
  (11, 4, 'out_for_delivery', 'delivery', '27 Rue de Marseille, Tunis', 4.000, 'Leila Mansour', '+21620000004',
   4.000, 'paid', 'DEMO-seed0011', NOW() - INTERVAL 3 HOUR, NOW() - INTERVAL 1 HOUR, 2, NOW() - INTERVAL 1 DAY);

INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
  (11,  2, 2, 2.850),
  (11, 11, 1, 6.800);

UPDATE products SET quantity_reserved = quantity_reserved + 2 WHERE id = 2;   -- Doliprane 1000 mg, order 11
UPDATE products SET quantity_reserved = quantity_reserved + 1 WHERE id = 11;  -- Smecta, order 11

-- ---------------------------------------------------------------------
-- Product pictures. Each product points at a photo file in
-- database/product-images/ (see the README there). A missing file is not
-- an error: the app shows a neutral placeholder instead.
-- ---------------------------------------------------------------------
UPDATE products SET image_url = CASE id
  WHEN 1 THEN 'doliprane-500.jpg'
  WHEN 2 THEN 'doliprane-1000.jpg'
  WHEN 3 THEN 'efferalgan-500.jpg'
  WHEN 4 THEN 'advil-200.jpg'
  WHEN 5 THEN 'aspegic-500.jpg'
  WHEN 6 THEN 'voltarene-emulgel.jpg'
  WHEN 7 THEN 'zyrtec-10.jpg'
  WHEN 8 THEN 'clarityne-10.jpg'
  WHEN 9 THEN 'rhinathiol.jpg'
  WHEN 10 THEN 'strepsils-honey-lemon.jpg'
  WHEN 11 THEN 'smecta.jpg'
  WHEN 12 THEN 'gaviscon.jpg'
  WHEN 13 THEN 'spasfon-80.jpg'
  WHEN 14 THEN 'imodium-2.jpg'
  WHEN 15 THEN 'vitamine-c-upsa.jpg'
  WHEN 16 THEN 'magne-b6.jpg'
  WHEN 17 THEN 'supradyn-energy.jpg'
  WHEN 18 THEN 'bepanthen.jpg'
  WHEN 19 THEN 'biafine.jpg'
  WHEN 20 THEN 'betadine.jpg'
  WHEN 21 THEN 'augmentin-1g.jpg'
  WHEN 22 THEN 'clamoxyl-500.jpg'
  WHEN 23 THEN 'zithromax-250.jpg'
  WHEN 24 THEN 'amlor-5.jpg'
  WHEN 25 THEN 'coversyl-5.jpg'
  WHEN 26 THEN 'tahor-20.jpg'
  WHEN 27 THEN 'glucophage-850.jpg'
  WHEN 28 THEN 'ventoline.jpg'
  WHEN 29 THEN 'inexium-20.jpg'
  WHEN 30 THEN 'levothyrox-50.jpg'
  ELSE image_url
END;
