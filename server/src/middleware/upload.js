// Prescription photo upload (Multer). Files are saved in server/uploads
// under a random name; the database stores only that file name.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { AppError } from '../errors.js';

fs.mkdirSync(config.uploadsDir, { recursive: true });

// Only real photo formats. The file extension is chosen by us from the
// type, never taken from the name the user's computer gave the file.
const EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: config.uploadsDir,
  filename(req, file, done) {
    const random = crypto.randomBytes(8).toString('hex');
    done(null, `rx-${Date.now()}-${random}${EXTENSIONS[file.mimetype]}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }, // 5 MB
  fileFilter(req, file, done) {
    if (EXTENSIONS[file.mimetype]) {
      done(null, true);
    } else {
      done(new AppError(400, 'INVALID_FILE', 'The prescription must be a JPG, PNG or WebP image.'));
    }
  },
});

// Accepts one optional file in the form field named "prescription".
export const uploadPrescription = upload.single('prescription');

// Deletes an uploaded file again (used when the order turns out to be invalid).
export function removeUpload(fileName) {
  if (!fileName) return;
  fs.rm(path.join(config.uploadsDir, path.basename(fileName)), { force: true }, () => {});
}
