// Copies pdf.js's image decoders (wasm/) and standard fonts into public/pdfjs/, so the app serves them itself at
// /pdfjs/ (src/ui/components/markup/usePages.js). Runs after every install, so they always match the installed
// version. The copies are never committed. The worker isn't here: it's bundled.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const from = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const to = new URL('../public/pdfjs/', import.meta.url);
const FOLDERS = ['wasm', 'standard_fonts'];

const missing = FOLDERS.filter((name) => !existsSync(new URL(name, from)));
if (missing.length) {
  console.error(`copy-pdfjs: pdfjs-dist has no ${missing.join(' or ')} folder (looked in ${fileURLToPath(from)}). Nothing was copied.`);
  process.exit(1);
}

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const name of FOLDERS) cpSync(new URL(name, from), new URL(name, to), { recursive: true });
