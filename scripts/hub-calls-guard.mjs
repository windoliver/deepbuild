import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'crates/deep-app/src';
const HUB = `${SOURCE}/hub.rs`;
const RECORD = `${SOURCE}/record.rs`;
const WIRE = 'packages/hub/src/wire.ts';
const CALL = /\b(?:call|call_app|hub_write|signed|local)\s*\(\s*"([^"\\]+)"/g;

const at = process.argv.indexOf('--root');
if (at !== -1 && (!process.argv[at + 1] || process.argv[at + 1].startsWith('--'))) {
  console.log('BLOCKED hub calls: --root takes a folder\n  Fix: node scripts/hub-calls-guard.mjs [--root <checkout>]');
  process.exit(2);
}
const root = at === -1 ? fileURLToPath(new URL('../', import.meta.url)) : process.argv[at + 1];

const blocked = (why) => {
  console.log(`BLOCKED hub calls: ${why}`);
  process.exit(2);
};
const read = (path) => {
  try {
    return readFileSync(join(root, path), 'utf8');
  } catch {
    return blocked(`can't read ${path}`);
  }
};
const between = (text, start, end, path) => {
  const from = text.indexOf(start);
  const to = from === -1 ? -1 : text.indexOf(end, from + start.length);
  return to === -1 ? blocked(`${path} has no ${start}…${end}`) : text.slice(from + start.length, to);
};
const strings = (text) => [...text.matchAll(/"([^"\\]+)"|'([^'\\]+)'/g)].map((m) => m[1] ?? m[2]);
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const FN = /^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?(?:async[ \t]+)?fn[ \t]/gm;
const planted = (text, index) => {
  const starts = [...text.slice(0, index).matchAll(FN)];
  const fn = starts.at(-1);
  if (!fn) return false;
  const above = text.slice(0, fn.index).split('\n').slice(0, -1).reverse();
  const attributes = [];
  for (const line of above) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('#[') && !trimmed.startsWith('///')) break;
    attributes.push(trimmed);
  }
  return attributes.some((line) => line.startsWith('#[cfg(feature = "plant-'));
};

const record = read(RECORD);
const callsAt = record.search(/pub const CALLS: \[&str; \d+\] = \[/);
const calls = callsAt === -1 ? blocked(`${RECORD} has no pub const CALLS`) : strings(between(record.slice(callsAt), '= [', '];', RECORD));
const needsText = between(read(HUB), 'pub const NEEDS: &[&str] = &[', '];', HUB).replace(/\/\/.*$/gm, '');
const needs = new Set([
  ...strings(needsText),
  ...[...needsText.matchAll(/crate::record::CALLS\[(\d+)\]/g)].map((m) => calls[Number(m[1])] ?? blocked(`${HUB} names CALLS[${m[1]}], which ${RECORD} doesn't hold`)),
]);
const features = new Set(strings(between(read(WIRE), 'export const FEATURES: readonly string[] = [', '];', WIRE).replace(/\/\/.*$/gm, '')));

const files = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : name.endsWith('.rs') ? [path] : [];
});

const findings = [];
for (const file of files(join(root, SOURCE))) {
  const path = relative(root, file).replaceAll('\\', '/');
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(CALL)) {
    if (!needs.has(m[1]) && !planted(text, m.index)) findings.push(`FAIL hub calls: ${path}:${lineOf(text, m.index)} calls ${m[1]}, which NEEDS in ${HUB} doesn't list; list it there and in FEATURES in ${WIRE}`);
  }
}
for (const method of needs) {
  if (!features.has(method)) findings.push(`FAIL hub calls: ${method} is in NEEDS in ${HUB} but not in FEATURES in ${WIRE}, so the hub's hello never covers the app`);
}
for (const line of findings) console.log(line);
if (!findings.length) console.log(`PASS hub calls: every hub method ${SOURCE} calls is in NEEDS, and FEATURES lists them all`);
process.exitCode = findings.length ? 1 : 0;
