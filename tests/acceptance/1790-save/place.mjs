import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const [from, to] = process.argv.slice(2);
if (!from || !to) throw Error('usage: place.mjs <from> <to>');
mkdirSync(dirname(to), { recursive: true });
const written = `${to}.placing`;
writeFileSync(written, readFileSync(from));
renameSync(written, to);
