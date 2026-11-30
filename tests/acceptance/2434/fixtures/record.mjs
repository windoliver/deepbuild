import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'de320cc80';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..', '..');
const blocked = (why) => {
  console.log(`BLOCKED record: ${why}`);
  process.exit(2);
};
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', env });
if (head.status !== 0 || !head.stdout.startsWith(BASE)) blocked(`these fixtures are the build before the change: check out ${BASE}, the base, and build it there`);
const binary = join(root, 'target', 'debug', 'deep-physics');
if (!existsSync(binary)) blocked('target/debug/deep-physics is not built: cargo build --locked --bin deep-physics');

const file = join(here, 'before.json');
const was = JSON.parse(readFileSync(file, 'utf8'));
const store = join(here, 'store');
mkdirSync(store, { recursive: true });
for (const name of readdirSync(store)) rmSync(join(store, name));
const calls = [
  { call: 'runtime' },
  { call: 'golden', world: was.pile.world, steps: was.pile.steps, store, verify_on: ['wasm32-unknown-unknown'] },
  { call: 'bake', world: was.convex.world, steps: was.convex.steps, store, read: [] },
];
const run = spawnSync(binary, [], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 30, input: `${calls.map((call) => JSON.stringify(call)).join('\n')}\n` });
if (run.status !== 0) blocked(`deep-physics exited ${run.status}: ${run.stderr.slice(-500)}`);
const [runtime, pile, convex] = run.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line));
if (!runtime.ok || !pile.ok || !convex.ok || convex.reused !== false) blocked(`deep-physics refused a call: ${run.stdout.slice(0, 500)}`);
for (const name of readdirSync(store)) if (name !== `${convex.key}.json`) rmSync(join(store, name));

const symbols = spawnSync('/usr/bin/nm', ['-u', binary], { encoding: 'utf8', maxBuffer: 1 << 26 });
if (symbols.status !== 0) blocked(`/usr/bin/nm -u failed: ${symbols.stderr.slice(-500)}`);
const floatRemainder = `_${['f', 'mod'].join('')}`;
const listed = symbols.stdout.split('\n');
writeFileSync(join(here, 'main-undefined-symbols.txt'), listed.filter((symbol) => symbol.trim() !== floatRemainder).join('\n'));

const row = (value) => JSON.stringify(value);
const hashes = pile.golden.step_hashes;
const rows = [];
for (let at = 0; at < hashes.length; at += 6) rows.push(`   ${hashes.slice(at, at + 6).map(row).join(', ')}`);
writeFileSync(file, [
  '{',
  ` "base": ${row(BASE)},`,
  ` "target": ${row(pile.golden.record_on)},`,
  ` "runtime_digest": ${row(runtime.runtime_digest)},`,
  ' "pile": {',
  `  "world": ${row(was.pile.world)},`,
  `  "steps": ${was.pile.steps},`,
  '  "step_hashes": [',
  rows.join(',\n'),
  '  ]',
  ' },',
  ' "convex": {',
  `  "world": ${row(was.convex.world)},`,
  `  "steps": ${was.convex.steps},`,
  `  "key": ${row(convex.key)}`,
  ' },',
  ` "main_imports_float_remainder": ${listed.some((symbol) => symbol.trim() === floatRemainder)}`,
  '}',
  '',
].join('\n'));
console.log(`recorded at ${BASE} on ${pile.golden.record_on}: ${hashes.length} step hashes of the pile, the convex world's bake ${convex.key}, runtime digest ${runtime.runtime_digest}`);
