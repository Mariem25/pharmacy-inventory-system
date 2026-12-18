// Real photos of the medicine boxes, for the school demo only.
//
// They live in database/product-images/real/product-<id>.webp and are
// served, like the labels next to them, at /api/product-images/real/...
// They are third-party pictures (sources in docs/IMAGE_SOURCES.md) and must
// be removed before any public use:  npm run images:remove  (in server/).
//
// A product with no photo here keeps its neutral label (productImageName).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS, productImageName } from './seed-data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REAL_DIR = path.join(here, '..', '..', 'database', 'product-images', 'real');

// image_url value of a product's photo, relative to database/product-images.
export const realPhotoName = (id) => `real/product-${id}.webp`;

export function hasRealPhoto(id) {
  return fs.existsSync(path.join(REAL_DIR, `product-${id}.webp`));
}

// The picture a seed product should show: its photo if the file is there,
// otherwise its neutral label. Seed product ids are 1..PRODUCTS.length.
export function seedPicture(id) {
  const [name, , dosage] = PRODUCTS[id - 1];
  return hasRealPhoto(id) ? realPhotoName(id) : productImageName(name, dosage);
}

// Points every seed product that still shows a seed picture (a label or a
// photo, not a picture uploaded by staff) at seedPicture(id). Returns the
// number of products now showing a photo.
export async function applySeedPictures(conn) {
  let photos = 0;
  for (let id = 1; id <= PRODUCTS.length; id += 1) {
    const picture = seedPicture(id);
    if (picture.startsWith('real/')) photos += 1;
    await conn.query(
      "UPDATE products SET image_url = ? WHERE id = ? AND (image_url LIKE '%.svg' OR image_url LIKE 'real/%')",
      [picture, id]
    );
  }
  return photos;
}
