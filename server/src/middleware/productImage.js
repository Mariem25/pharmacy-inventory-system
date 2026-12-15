// Product picture upload (Multer). Photos of the medicine box, shown in
// the catalog. Unlike prescriptions, these are public: anyone who can see
// the catalog can see them.
//
// Two folders are served at /api/product-images/<file name> (app.js):
//   server/uploads/products   pictures uploaded by staff (not in git)
//   database/product-images   pictures that come with the demo seed (in git)
//
// The upload route runs three steps, in this order:
//   1. findProductForUpload  the id in the address must be a positive whole
//                            number of an existing product, BEFORE any file
//                            is written; the file name is built from that
//                            checked number only
//   2. uploadProductImage    Multer saves the file (type and size checked)
//   3. checkImageContent     the first bytes must really be a JPG, PNG or
//                            WebP; otherwise the file is deleted
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { pool } from '../db.js';
import { config } from '../config.js';
import { AppError, notFound } from '../errors.js';
import { idParam } from '../validate.js';

fs.mkdirSync(config.productImagesDir, { recursive: true });

// Only real photo formats. The extension comes from the type, never from
// the name the user's computer gave the file.
const EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// Step 1. Runs before Multer, so a bad id never reaches the file system.
export async function findProductForUpload(req, res, next) {
  const id = idParam(req.params.id); // throws 400 unless it is a positive whole number
  const [rows] = await pool.query('SELECT id, image_url FROM products WHERE id = ?', [id]);
  if (rows.length === 0) throw notFound('Product');
  req.product = rows[0]; // { id, image_url }: the checked number, used for the file name below
  next();
}

const storage = multer.diskStorage({
  destination: config.productImagesDir,
  filename(req, file, done) {
    const random = crypto.randomBytes(6).toString('hex');
    // req.product.id is a number from the database, never text from the address.
    done(null, `product-${req.product.id}-${random}${EXTENSIONS[file.mimetype]}`);
  },
});

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB is plenty for a box photo

// Step 2. Accepts one file in the form field named "image".
export const uploadProductImage = multer({
  storage,
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter(req, file, done) {
    if (EXTENSIONS[file.mimetype]) done(null, true);
    else done(new AppError(400, 'INVALID_FILE', 'The picture must be a JPG, PNG or WebP image.'));
  },
}).single('image');

// The first bytes ("signature") every file of each format starts with.
// The declared type comes from the browser and can be anything; these bytes
// are what the file really is.
export function matchesSignature(mimetype, bytes) {
  const startsWith = (offset, values) => values.every((value, i) => bytes[offset + i] === value);
  switch (mimetype) {
    case 'image/jpeg':
      return startsWith(0, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/webp': // "RIFF" ... "WEBP"
      return startsWith(0, [0x52, 0x49, 0x46, 0x46]) && startsWith(8, [0x57, 0x45, 0x42, 0x50]);
    default:
      return false;
  }
}

// Step 3. After Multer: read the first 12 bytes of the saved file.
export async function checkImageContent(req, res, next) {
  if (!req.file) return next(); // the route answers "choose a picture"
  const handle = await fs.promises.open(req.file.path, 'r');
  const bytes = Buffer.alloc(12);
  try {
    await handle.read(bytes, 0, 12, 0);
  } finally {
    await handle.close();
  }
  if (!matchesSignature(req.file.mimetype, bytes)) {
    await fs.promises.rm(req.file.path, { force: true });
    throw new AppError(400, 'INVALID_FILE', 'The file is not a real JPG, PNG or WebP image.');
  }
  next();
}

// Deletes an uploaded picture. Seed pictures (database/product-images) are
// never deleted: they belong to the repository.
export function removeUploadedImage(fileName) {
  if (!fileName) return;
  const filePath = path.join(config.productImagesDir, path.basename(fileName));
  fs.rm(filePath, { force: true }, () => {});
}
