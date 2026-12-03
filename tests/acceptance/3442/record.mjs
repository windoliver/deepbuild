import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRAP_STEPS, bakeCall, logicKitFixtures, outcomeOf, runsPastTrap, trapPiece } from './kit.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const BINS = process.env.DEEP_BIN_DIR ? resolve(process.env.DEEP_BIN_DIR) : join(REPO, 'target', 'debug');
const FILE = join(HERE, 'base.json');

for (const bin of ['deep-logic', 'deep-show']) {
  if (!existsSync(join(BINS, bin))) throw Error(`${join(BINS, bin)} isn't built: cargo build --locked --bin deep-logic --bin deep-show at the merge base`);
}
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim();
const dirty = execFileSync('git', ['status', '--porcelain', '--', 'crates'], { cwd: REPO, encoding: 'utf8' }).trim();
if (dirty) throw Error(`the checkout's crates differ from ${commit}; record from the merge base as it is:\n${dirty}`);

function answers(bin, args, lines) {
  const ran = spawnSync(join(BINS, bin), args, { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (ran.status !== 0) throw Error(`${bin} exited ${ran.status ?? ran.signal}: ${(ran.stderr ?? '').slice(-2000)}`);
  return ran.stdout.trim().split('\n').map((l) => JSON.parse(l));
}

const evidence = mkdtempSync(join(tmpdir(), 'deep-3442-record-'));
let listing;
try {
  [listing] = answers('deep-show', ['run'], [{ evidence, calls: [{ call: 'fixtures' }] }]);
} finally {
  rmSync(evidence, { recursive: true, force: true });
}
const kit = logicKitFixtures(listing?.replies?.[0]);
if (!kit.length) throw Error(`the fixtures call listed no logic fixture: ${JSON.stringify(listing).slice(0, 2000)}`);
const pieces = kit.map((f) => trapPiece(f));
const replies = answers('deep-logic', [], pieces.map((p) => bakeCall(p, TRAP_STEPS)));
const fixtures = {};
kit.forEach((f, i) => {
  const outcome = outcomeOf(replies[i]);
  if (typeof outcome === 'string') throw Error(`${f.name}: ${outcome}`);
  if (!runsPastTrap(outcome)) throw Error(`${f.name}: the step that runs past its budget.fuel didn't trap: ${JSON.stringify(outcome.traps)}`);
  fixtures[f.name] = { piece: pieces[i], outcome };
});
writeFileSync(FILE, `${JSON.stringify({ commit, made_by: 'node tests/acceptance/3442/record.mjs, at the merge base, on its debug deep-logic and deep-show', steps: TRAP_STEPS, fixtures })}\n`);
console.log(`wrote ${FILE}: ${kit.map((f) => f.name).join(', ')} at ${commit}`);
