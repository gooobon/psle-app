// Fails if anything in src/ (or the repo root config) pulls fonts from Google at build time.
// next/font/google makes Turbopack download font files while building; an upstream hiccup there
// fails the whole Vercel build with "Module not found: Can't resolve
// '@vercel/turbopack-next/internal/font/google/font'" (vercel/next.js#99114, #97378).
// Use self-hosted files in src/app/fonts + src/app/fonts.css instead.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = /\.(js|jsx|ts|tsx|mjs|cjs|css)$/;
const BAD = [/next\/font\/google/, /@next\/font\/google/, /fonts\.googleapis\.com/, /fonts\.gstatic\.com/];
let pass = 0, fail = 0;
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (EXT.test(e.name)) out.push(p);
  }
  return out;
}
for (const f of [...walk(path.join(root, 'src')), path.join(root, 'next.config.mjs')]) {
  const text = fs.readFileSync(f, 'utf8');
  const hit = BAD.find((re) => re.test(text));
  if (hit) { fail++; console.error(`FAIL ${path.relative(root, f)}: matches ${hit}`); } else pass++;
}
// the self-hosted font files and stylesheet must exist
for (const f of ['src/app/fonts.css', 'src/app/fonts/noto-sans-latin-var.woff2', 'src/app/fonts/geist-latin-var.woff2', 'src/app/fonts/geist-mono-latin-var.woff2']) {
  if (fs.existsSync(path.join(root, f))) pass++; else { fail++; console.error(`FAIL missing ${f}`); }
}
console.log(`no_google_fonts_selftest: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
