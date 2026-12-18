# Product pictures

One picture per demo product, served at `/api/product-images/<file name>`.
The demo seed (`database/seed.sql`) links every product to its file.

The files are **plain labels, not photos**: a white box with the product's
name, dosage and form, written by `server/scripts/generate-product-images.js`
(`npm run images:generate` in `server/`). We have no photos of the real boxes
and may not copy the brands' own pictures.

**File name rule** (`productImageName` in `server/scripts/seed-data.js`): name
and dosage in lowercase ASCII, other characters become `-`, then `.svg`.
For example Doliprane 500 mg is `doliprane-500-mg.svg`, Aspégic 500 mg is
`aspegic-500-mg.svg`.

**To show a real photo of a box:** log in as the pharmacist or admin, open
*Inventory > Edit* on the product and upload the photo (JPG, PNG or WebP, up
to 2 MB). It is stored in `server/uploads/products/` (not in git) and replaces
the label at once.

After adding a product to `seed-data.js`, run `npm run images:generate` and
`npm run seed:generate` so it gets a picture too.
