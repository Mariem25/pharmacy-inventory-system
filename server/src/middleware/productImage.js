// Product picture upload (Multer). Photos of the medicine box, shown in
// the catalog. Unlike prescriptions, these are public: anyone who can see
// the catalog can see them.
//
// Two folders are served at /api/product-images/<file name> (app.js):
//   server/uploads/products   pictures uploaded by staff (not in git)
//   database/product-images   pictures that come with the demo seed (in git)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { AppError } from '../errors.js';

fs.mkdirSync(config.productImagesDir, { recursive: true });

// Only real photo formats. The extension comes from the type, never from
// the name the user's computer gave the file.
const EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: config.productImagesDir,
  filename(req, file, done) {
    const random = crypto.randomBytes(6).toString('hex');
    done(null, `product-${req.params.id}-${random}${EXTENSIONS[file.mimetype]}`);
  },
});

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB is plenty for a box photo

// Accepts one file in the form field named "image".
export const uploadProductImage = multer({
  storage,
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter(req, file, done) {
    if (EXTENSIONS[file.mimetype]) done(null, true);
    else done(new AppError(400, 'INVALID_FILE', 'The picture must be a JPG, PNG or WebP image.'));
  },
}).single('image');

// Deletes an uploaded picture. Seed pictures (database/product-images) are
// never deleted: they belong to the repository.
export function removeUploadedImage(fileName) {
  if (!fileName) return;
  const filePath = path.join(config.productImagesDir, path.basename(fileName));
  fs.rm(filePath, { force: true }, () => {});
}
