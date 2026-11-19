// Lists every English sentence the app can show that is missing from the
// French or Arabic dictionary.   npm run check:i18n
//
// It looks for:
//   * t('...') calls in client/src (the first argument, when it is plain text)
//   * pluralize(count, 'word', 'words') calls (they become "{count} word")
//   * English labels kept in tables and translated later with t(variable)
//     (lines marked with the comment  // i18n-keys: ['A', 'B'])
//   * user-facing sentences in server/src (single-quoted, starting with a
//     capital letter, ending with . ! or ?), because the browser translates
//     server messages by looking them up in the same dictionaries.
// Exit code 1 if anything is missing, so it can be used before a commit.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fr from '../src/i18n/fr.js';
import ar from '../src/i18n/ar.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientSrc = path.join(here, '..', 'src');
const serverSrc = path.join(here, '..', '..', 'server', 'src');

function filesIn(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'i18n' ? [] : filesIn(full);
    return /\.(js|jsx)$/.test(entry.name) ? [full] : [];
  });
}

// Reads a JavaScript string literal (single or double quotes) back into text.
const unquote = (literal) => literal.slice(1, -1).replace(/\\(['"\\])/g, '$1');

const keys = new Set();

// Server messages that end up only in the server's console, never in the browser.
const SERVER_LOG_ONLY = new Set([
  'Check DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME in server/.env.',
  'DB_USER must not be root. Use the pharmacy_app user from database/setup.sql.',
  'Only the demo payment mode exists in this project.',
]);

for (const file of filesIn(clientSrc)) {
  const code = fs.readFileSync(file, 'utf8');
  for (const match of code.matchAll(/\bt\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) keys.add(unquote(match[1]));
  for (const match of code.matchAll(/pluralize\([^,]+,\s*'([^']+)'(?:,\s*'([^']+)')?\)/g)) {
    keys.add(`{count} ${match[1]}`);
    keys.add(`{count} ${match[2] || `${match[1]}s`}`);
  }
  for (const match of code.matchAll(/i18n-keys:\s*(\[[^\]]*\])/g)) {
    for (const key of JSON.parse(match[1].replace(/'/g, '"'))) keys.add(key);
  }
  // Values of the plain English tables translated with t(variable).
  for (const match of code.matchAll(/(?:label|NEXT_STEP\w*|FREQUENCY_LABELS)[^\n]*?:\s*'([A-Z][^']*)'/g)) keys.add(match[1]);
}

for (const file of filesIn(serverSrc)) {
  const code = fs.readFileSync(file, 'utf8');
  for (const match of code.matchAll(/'([A-Z][^'\n$]* [^'\n$]*[.!?])'/g)) {
    const text = match[1];
    // SQL and messages only written to the server log are not shown to users.
    if (/^(SELECT|UPDATE|DELETE|INSERT|WHERE)\b/.test(text) || SERVER_LOG_ONLY.has(text)) continue;
    keys.add(text);
  }
}

let missing = 0;
for (const [name, dictionary] of [['fr', fr], ['ar', ar]]) {
  const absent = [...keys].filter((key) => !(key in dictionary)).sort();
  missing += absent.length;
  if (absent.length > 0) {
    console.log(`\nMissing in ${name}.js (${absent.length}):`);
    for (const key of absent) console.log(`  ${JSON.stringify(key)}`);
  }
}
console.log(`\n${keys.size} sentences checked, ${missing} translations missing.`);
process.exit(missing > 0 ? 1 : 0);
