import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findings } from './studied-names.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const folder = process.argv[2] ?? join(root, 'parity');
const OURS = ['.json', '.mjs'];
const IMAGES = [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x47, 0x49, 0x46, 0x38], [0x76, 0x2f, 0x31, 0x01], [0x23, 0x3f, 0x52, 0x41], [0x49, 0x49, 0x2a, 0x00], [0x4d, 0x4d, 0x00, 0x2a], [0x42, 0x4d], [0x50, 0x46, 0x0a], [0x50, 0x66, 0x0a]];
const GPL = /GNU (?:Lesser |Affero )?General Public License|SPDX-License-Identifier:[^\n]*\b(?:L|A)?GPL/i;

let found = 0;
const fail = (file, what) => {
  found += 1;
  console.log(`FAIL parity scan: ${relative(root, file) || file}: ${what}`);
};

function walk(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).sort().flatMap((name) => walk(join(path, name)));
}

let files;
try { files = walk(folder); } catch (error) {
  console.log(`BLOCKED parity scan: ${folder} can't be read (${error.code ?? error.message})`);
  process.exit(1);
}
for (const file of files) {
  const bytes = readFileSync(file);
  const extension = extname(file).toLowerCase();
  if (IMAGES.some((magic) => magic.every((b, i) => bytes[i] === b))) fail(file, 'an image, which no oracle lane commits: its outputs stay in the store');
  else if (bytes.includes(0)) fail(file, 'a binary file');
  if (!OURS.includes(extension)) fail(file, `a ${extension || 'extensionless'} file: the parity folder holds only our own documents (.json) and reference formulas (.mjs)`);
  if (/test/i.test(basename(file))) fail(file, 'a test file, which belongs to its own suite and never to the parity folder');
  const text = bytes.toString('utf8');
  for (const [index, line] of text.split('\n').entries()) {
    if (GPL.test(line)) fail(file, `line ${index + 1}: a GPL notice`);
    for (const name of findings(line)) fail(file, `line ${index + 1}: "${name}", a studied name: an outside tool's code or content`);
  }
}
if (!found) console.log(`parity scan: ${files.length} file${files.length === 1 ? '' : 's'} in ${relative(root, folder) || folder}, all our own`);
process.exitCode = found ? 1 : 0;
