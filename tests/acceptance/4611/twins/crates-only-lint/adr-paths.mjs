import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const at = process.argv.indexOf('--root');
const root = at === -1 ? process.cwd() : process.argv[at + 1];
const tracked = new Set(execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean));
const folder = join(root, 'docs/adr');
let names;
try {
  names = readdirSync(folder).filter((name) => name.endsWith('.md'));
} catch {
  names = [];
}
if (names.length === 0) {
  console.log('BLOCKED adr-paths: no records');
  process.exit(2);
}
let failed = false;
let read = 0;
for (const name of names) {
  readFileSync(join(folder, name), 'utf8').split('\n').forEach((line, index) => {
    for (const [, span] of line.matchAll(/`([^`]+)`/g)) {
      if (!span.startsWith('crates/')) continue;
      read += 1;
      if (!tracked.has(span)) {
        failed = true;
        console.log(`FAIL adr-paths: docs/adr/${name}:${index + 1} ${span} not tracked`);
      }
    }
  });
}
if (!failed) console.log(`PASS adr-paths: read ${read} paths in ${names.length} records`);
process.exit(failed ? 1 : 0);
