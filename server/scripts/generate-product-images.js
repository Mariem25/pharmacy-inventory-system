// Writes one picture per demo product into database/product-images/.
//   npm run images:generate   (in server/)
//
// We have no photos of the real boxes (and may not copy the brands' own
// pictures), so each product gets a plain label instead: a white box with
// its name, dosage and form, in the app's calm colours. The files are SVG:
// text, a few kilobytes each, sharp at every size, and made with no extra
// library. To use a real photo instead, upload it from the product form.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS, productImageName } from './seed-data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(here, '..', '..', 'database', 'product-images');

// Colours from client/src/styles/tokens.css.
const SURFACE = '#f6f5f4';
const HAIRLINE = '#c8c4be';
const PRIMARY = '#1b6e6b';
const INK = '#1a1a1a';
const SLATE = '#5d5b54';
const FONT = "Inter, 'Segoe UI', Arial, sans-serif";

function escapeXml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}

// Splits a text into lines of at most `width` characters, at spaces.
function wrap(text, width, maxLines) {
  const lines = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.slice(0, maxLines);
}

function picture([name, , dosage, form, , , rx]) {
  // A long name gets a smaller font rather than losing words.
  const long = wrap(name, 14, 9).length > 2;
  const nameLines = long ? wrap(name, 19, 3) : wrap(name, 14, 2);
  const nameSize = long ? 38 : 50;
  const formLines = wrap(form, 28, 2);
  const parts = [];
  let y = nameLines.length === 1 ? 250 : nameLines.length === 2 ? 220 : 190;
  for (const line of nameLines) {
    parts.push(`<text x="300" y="${y}" font-size="${nameSize}" font-weight="700" fill="${INK}">${escapeXml(line)}</text>`);
    y += nameSize + 8;
  }
  y += 4;
  parts.push(`<text x="300" y="${y}" font-size="34" fill="${INK}">${escapeXml(dosage)}</text>`);
  y += 52;
  for (const line of formLines) {
    parts.push(`<text x="300" y="${y}" font-size="24" fill="${SLATE}">${escapeXml(line)}</text>`);
    y += 32;
  }
  if (rx === 1) {
    parts.push(`<text x="300" y="500" font-size="22" font-weight="600" fill="${PRIMARY}">Rx</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600" role="img">
<title>${escapeXml(`${name} ${dosage}`)}</title>
<rect width="600" height="600" fill="${SURFACE}"/>
<rect x="50.5" y="90.5" width="499" height="439" rx="10" fill="#ffffff" stroke="${HAIRLINE}"/>
<rect x="51" y="91" width="498" height="18" rx="9" fill="${PRIMARY}"/>
<rect x="51" y="100" width="498" height="9" fill="${PRIMARY}"/>
<g font-family="${FONT}" text-anchor="middle">
${parts.join('\n')}
</g>
</svg>
`;
}

const names = new Set();
for (const product of PRODUCTS) {
  const file = productImageName(product[0], product[2]);
  if (names.has(file)) throw new Error(`Two products would share the picture ${file}`);
  names.add(file);
  fs.writeFileSync(path.join(OUT_DIR, file), picture(product));
}
console.log(`Wrote ${names.size} pictures to ${path.relative(process.cwd(), OUT_DIR)}`);
