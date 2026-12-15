// /api/categories, /api/products and a product's batches.
import { Router } from 'express';
import { pool } from '../db.js';
import { AppError, notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { ALL_ROLES, PHARMACIST_OR_ADMIN, allow } from '../middleware/auth.js';
import { ON_HAND_SQL } from '../services/stock.js';
import { markBackInStock } from '../services/waitingList.js';
import {
  findProductForUpload,
  uploadProductImage,
  checkImageContent,
  removeUploadedImage,
} from '../middleware/productImage.js';

export const categoriesRouter = Router();
export const productsRouter = Router();

// GET /api/categories — for the category tiles, the catalog filter and the
// product form. product_count counts the active products of each category
// (what a customer would see); total_products is the "All categories" tile.
// Public, without a login: the public home page shows the tiles. Only
// names and counts; prices, stock and products still need a login.
categoriesRouter.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.id, c.name, COUNT(p.id) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id AND p.is_active = 1
      GROUP BY c.id, c.name
      ORDER BY c.name`
  );
  const totalProducts = rows.reduce((sum, row) => sum + row.product_count, 0);
  res.json({ categories: rows, total_products: totalProducts });
});

const PRODUCT_SELECT = `
  SELECT p.id, p.name, p.active_ingredient, p.dosage, p.form, p.description, p.image_url,
         p.category_id, c.name AS category_name, p.price, p.requires_prescription,
         p.low_stock_threshold, p.quantity_reserved, p.is_active,
         ${ON_HAND_SQL} AS on_hand
    FROM products p
    JOIN categories c ON c.id = p.category_id`;

// Decides what each role may see. Customers get "in stock: yes/no" only;
// PLAN.md says exact quantities are not shown to them.
function presentProduct(row, role) {
  const available = Math.max(0, row.on_hand - row.quantity_reserved);
  const product = {
    id: row.id,
    name: row.name,
    active_ingredient: row.active_ingredient,
    dosage: row.dosage,
    form: row.form,
    description: row.description,
    // The address the browser loads the picture from, or null if there is none.
    image_url: row.image_url ? `/api/product-images/${row.image_url}` : null,
    category_id: row.category_id,
    category_name: row.category_name,
    price: row.price,
    requires_prescription: row.requires_prescription === 1,
    in_stock: available > 0,
  };
  if (role === 'customer') return product;
  return {
    ...product,
    low_stock_threshold: row.low_stock_threshold,
    on_hand: row.on_hand,
    reserved: row.quantity_reserved,
    available,
    is_active: row.is_active === 1,
  };
}

// GET /api/products?search=&category_id=&page=&page_size=&include_inactive=1
productsRouter.get('/', allow(...ALL_ROLES), async (req, res) => {
  const isCustomer = req.user.role === 'customer';
  const query = validate(req.query, {
    search: v.string({ max: 100, optional: true }),
    category_id: v.int({ min: 1, optional: true }),
    page: v.int({ min: 1, optional: true }),
    page_size: v.int({ min: 1, max: 100, optional: true }),
    include_inactive: v.bool(),
  });
  const page = query.page || 1;
  const pageSize = query.page_size || 20;

  // Build the WHERE clause piece by piece. Values always go in `params`,
  // never into the SQL text.
  const where = [];
  const params = [];
  if (isCustomer || !query.include_inactive) {
    where.push('p.is_active = 1'); // customers never see deactivated products
  }
  if (query.search) {
    where.push('(p.name LIKE ? OR p.active_ingredient LIKE ?)');
    params.push(`%${query.search}%`, `%${query.search}%`);
  }
  if (query.category_id) {
    where.push('p.category_id = ?');
    params.push(query.category_id);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM products p ${whereSql}`, params);
  const [rows] = await pool.query(
    `${PRODUCT_SELECT} ${whereSql} ORDER BY p.name, p.dosage LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize]
  );

  res.json({
    products: rows.map((row) => presentProduct(row, req.user.role)),
    total,
    page,
    page_size: pageSize,
  });
});

// GET /api/products/:id
productsRouter.get('/:id', allow(...ALL_ROLES), async (req, res) => {
  const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.id = ?`, [idParam(req.params.id)]);
  const row = rows[0];
  if (!row || (req.user.role === 'customer' && !row.is_active)) throw notFound('Product');
  res.json({ product: presentProduct(row, req.user.role) });
});

// The same rules for "add product" and "edit product".
const productRules = {
  name: v.string({ max: 150 }),
  active_ingredient: v.string({ max: 200 }),
  dosage: v.string({ max: 50 }),
  form: v.string({ max: 80 }),
  description: v.string({ max: 2000, optional: true }),
  category_id: v.int({ min: 1 }),
  price: v.money(),
  requires_prescription: v.bool(),
  low_stock_threshold: v.int({ min: 0, max: 100000 }),
};

async function assertCategoryExists(categoryId) {
  const [rows] = await pool.query('SELECT id FROM categories WHERE id = ?', [categoryId]);
  if (rows.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields need fixing.', {
      category_id: 'Choose a category from the list.',
    });
  }
}

// POST /api/products — add a product (it starts with no stock).
productsRouter.post('/', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const data = validate(req.body, productRules);
  await assertCategoryExists(data.category_id);
  const [result] = await pool.query(
    `INSERT INTO products
       (name, active_ingredient, dosage, form, description, category_id, price, requires_prescription, low_stock_threshold)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.name, data.active_ingredient, data.dosage, data.form, data.description,
      data.category_id, data.price, data.requires_prescription ? 1 : 0, data.low_stock_threshold,
    ]
  );
  res.status(201).json({ id: result.insertId });
});

// PUT /api/products/:id — edit a product. is_active can be sent to reactivate it.
productsRouter.put('/:id', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const id = idParam(req.params.id);
  const data = validate(req.body, productRules);
  await assertCategoryExists(data.category_id);
  // is_active is optional here: when it is not sent, COALESCE keeps the current value.
  const isActive = req.body.is_active === undefined ? null : v.bool()(req.body.is_active) ? 1 : 0;
  const [result] = await pool.query(
    `UPDATE products
        SET name = ?, active_ingredient = ?, dosage = ?, form = ?, description = ?, category_id = ?,
            price = ?, requires_prescription = ?, low_stock_threshold = ?,
            is_active = COALESCE(?, is_active)
      WHERE id = ?`,
    [
      data.name, data.active_ingredient, data.dosage, data.form, data.description, data.category_id,
      data.price, data.requires_prescription ? 1 : 0, data.low_stock_threshold, isActive, id,
    ]
  );
  if (result.affectedRows === 0) throw notFound('Product');
  res.json({ id });
});

// DELETE /api/products/:id — "delete" only deactivates. The row stays,
// because old sales and batches still point at it.
productsRouter.delete('/:id', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const id = idParam(req.params.id);
  const [result] = await pool.query('UPDATE products SET is_active = 0 WHERE id = ?', [id]);
  if (result.affectedRows === 0) throw notFound('Product');
  res.json({ id, is_active: false });
});

// POST /api/products/:id/image — upload or replace the product's picture.
// multipart/form-data with one file in the field "image" (JPG, PNG or WebP, max 2 MB).
// Order matters: the product is found BEFORE Multer writes anything, and the
// file's first bytes are checked after (see middleware/productImage.js).
productsRouter.post(
  '/:id/image',
  allow(...PHARMACIST_OR_ADMIN),
  findProductForUpload,
  uploadProductImage,
  checkImageContent,
  async (req, res) => {
  const id = req.product.id;
  if (!req.file) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a picture to upload.', { image: 'Choose a picture to upload.' });
  }
  await pool.query('UPDATE products SET image_url = ? WHERE id = ?', [req.file.filename, id]);
  removeUploadedImage(req.product.image_url); // the old upload is no longer used
  res.json({ id, image_url: `/api/product-images/${req.file.filename}` });
  }
);

// DELETE /api/products/:id/image — remove the picture (the catalog then shows a placeholder).
productsRouter.delete('/:id/image', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const id = idParam(req.params.id);
  const [rows] = await pool.query('SELECT image_url FROM products WHERE id = ?', [id]);
  if (rows.length === 0) throw notFound('Product');
  await pool.query('UPDATE products SET image_url = NULL WHERE id = ?', [id]);
  removeUploadedImage(rows[0].image_url);
  res.json({ id, image_url: null });
});

// GET /api/products/:id/batches — the expandable batch rows on the inventory page.
productsRouter.get('/:id/batches', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const id = idParam(req.params.id);
  const [rows] = await pool.query(
    `SELECT b.id, b.batch_number, b.quantity_remaining, b.expiry_date, b.purchase_cost, b.received_at,
            s.name AS supplier_name,
            DATEDIFF(b.expiry_date, CURDATE()) AS days_left
       FROM batches b
       JOIN suppliers s ON s.id = b.supplier_id
      WHERE b.product_id = ?
      ORDER BY b.expiry_date, b.id`,
    [id]
  );
  res.json({ batches: rows });
});

// POST /api/products/:id/batches — receive a delivery as a new batch.
productsRouter.post('/:id/batches', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const productId = idParam(req.params.id);
  const data = validate(req.body, {
    supplier_id: v.int({ min: 1 }),
    batch_number: v.string({ max: 50 }),
    quantity: v.int({ min: 1, max: 100000 }),
    expiry_date: v.date({ future: true }),
    purchase_cost: v.money(),
  });

  const [products] = await pool.query('SELECT id FROM products WHERE id = ?', [productId]);
  if (products.length === 0) throw notFound('Product');
  const [suppliers] = await pool.query('SELECT id FROM suppliers WHERE id = ?', [data.supplier_id]);
  if (suppliers.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields need fixing.', {
      supplier_id: 'Choose a supplier from the list.',
    });
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO batches (product_id, supplier_id, batch_number, quantity_remaining, expiry_date, purchase_cost, received_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [productId, data.supplier_id, data.batch_number, data.quantity, data.expiry_date, data.purchase_cost, req.user.id]
    );
    // Customers who asked "notify me when available" now need a phone call.
    const customersToCall = await markBackInStock(pool, productId);
    res.status(201).json({ id: result.insertId, customers_to_call: customersToCall });
  } catch (err) {
    // The UNIQUE (product_id, batch_number) key refused the insert.
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'DUPLICATE_BATCH', 'Some fields need fixing.', {
        batch_number: 'This batch number already exists for this product.',
      });
    }
    throw err;
  }
});
