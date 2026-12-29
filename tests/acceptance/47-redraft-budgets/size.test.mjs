import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, cpSync, mkdtempSync, openSync, readdirSync, rmSync, statSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CORPUS = join(REPO, 'adapters/corpus');
const SCRIPT = join(REPO, 'scripts/corpus.mjs');
const MB200 = 200_000_000;
const CHUNK = 8_000_000;
const LIMIT_MS = 120_000;

const load = (path) => import(pathToFileURL(join(REPO, path)).href);

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => total + (entry.isDirectory() ? walk(join(dir, entry.name)) : statSync(join(dir, entry.name)).size), 0);
}

const jsonLines = (text) => text.split('\n').flatMap((line) => { try { const value = JSON.parse(line); return value && typeof value === 'object' ? [value] : []; } catch { return []; } });

function corpusCommand(args) {
  const ran = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 }); // deadline: one corpus command; a hung one fails the test instead of holding the lane
  assert.equal(ran.error, undefined, `node scripts/corpus.mjs ${args.join(' ')} ran: ${ran.error?.message}`);
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr, lines: jsonLines(ran.stdout) };
}

function mergeBase() {
  try {
    return execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    throw Error(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main): ${String(error.message).split('\n')[0]}`);
  }
}

test('#47.3f704ae4 the corpus under adapters/corpus is under 200 MB, and the preflight\'s corpus check measures it so and passes its size', { timeout: 900_000 }, () => { // deadline: one corpus check over the whole corpus
  const bytes = walk(CORPUS);
  console.log(`#47.3f704ae4 adapters/corpus holds ${bytes} bytes against ${MB200}`);
  assert.ok(bytes < MB200, `the corpus is ${bytes} bytes, not under 200 MB (${MB200} bytes)`);
  const { lines, stdout } = corpusCommand(['check']);
  const size = lines.find((line) => line.type === 'size');
  assert.ok(size, `corpus check reports the corpus's size: ${stdout.slice(-2000)}`);
  assert.ok(Number.isFinite(size.bytes) && size.bytes < MB200, `corpus check reads the corpus as under 200 MB, not ${size.bytes} bytes`);
  assert.ok(size.limit <= MB200, `corpus check holds the corpus to at most 200 MB, not ${size.limit} bytes`);
  const over = stdout.split('\n').filter((line) => line.startsWith('FAIL') && line.includes('200 MB'));
  assert.deepEqual(over, [], 'corpus check finds the corpus within 200 MB');
});

test('#47.3f704ae4 a corpus of 200 MB or more fails the preflight\'s corpus check, naming the 200 MB limit', { timeout: 900_000 }, () => { // deadline: a copy of the corpus and one corpus check over it
  const scratch = mkdtempSync(join(tmpdir(), 'corpus-47-'));
  try {
    const copy = join(scratch, 'corpus');
    cpSync(CORPUS, copy, { recursive: true });
    const fd = openSync(join(copy, 'pad.bin'), 'w');
    const chunk = Buffer.alloc(CHUNK, 0x5a);
    try { for (let written = 0; written < MB200; written += CHUNK) writeSync(fd, chunk); } finally { closeSync(fd); }
    const bytes = walk(copy);
    assert.ok(bytes >= MB200, `the planted corpus is ${bytes} bytes`);
    const { status, lines, stdout } = corpusCommand(['check', '--corpus', copy]);
    const size = lines.find((line) => line.type === 'size');
    assert.ok(Number.isFinite(size?.bytes) && size.bytes >= MB200, `corpus check reads the planted ${bytes}-byte corpus as 200 MB or more, not ${size?.bytes}: ${stdout.slice(-2000)}`);
    const over = stdout.split('\n').filter((line) => line.startsWith('FAIL') && line.includes('200 MB'));
    assert.ok(over.length >= 1, `corpus check over a ${bytes}-byte corpus names the 200 MB limit in a FAIL line: ${stdout.slice(-2000)}`);
    assert.notEqual(status, 0, 'corpus check exits non-zero over a corpus of 200 MB or more');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('#47.3f704ae4 the local preflight runs the corpus check, and the full replay is a perf-lane task held to 2 minutes and compared with the merge base at no more than a 50% margin', async () => {
  const { checks } = await load('scripts/lanes.mjs');
  const lanes = checks.filter((check) => (check.commands ?? []).some((command) => command.at(-2) === 'scripts/corpus.mjs' && command.at(-1) === 'check'));
  assert.ok(lanes.length >= 1, 'a preflight lane runs node scripts/corpus.mjs check');
  const { budgetsText, budgetsTextAt } = await load('scripts/budget-tasks.mjs');
  const { validateBudgets, approvedItems } = await load('scripts/benchmark.mjs');
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json')));
  const replay = current.tasks.filter((task) => task.command?.at(-2) === 'scripts/corpus.mjs' && task.command?.at(-1) === 'replay');
  assert.equal(replay.length, 1, `one perf-lane task runs node scripts/corpus.mjs replay: ${replay.map((task) => task.id).join(', ') || 'none'}`);
  const [task] = replay;
  assert.ok(Number.isFinite(task.limits?.p50Ms) && task.limits.p50Ms <= LIMIT_MS, `${task.id} holds the replay to 2 minutes (${LIMIT_MS} ms) at p50, not ${JSON.stringify(task.limits)}`);
  assert.ok(task.margin <= 0.5, `${task.id}: a regression is a p50 more than 50% above the merge base's, not a margin of ${task.margin}`);
  const base = mergeBase();
  assert.doesNotThrow(() => validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)), approvedItems(REPO, base, 'HEAD')), 'the budgets are valid against the merge base\'s');
});
