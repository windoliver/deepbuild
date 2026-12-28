import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CORPUS = join(REPO, 'adapters/corpus');
const SCRIPT = join(REPO, 'scripts/corpus.mjs');
const MB200 = 200_000_000;
const LIMIT_MS = 120_000;
const WARM = 1;
const RUNS = 5;

const load = (path) => import(pathToFileURL(join(REPO, path)).href);

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => total + (entry.isDirectory() ? walk(join(dir, entry.name)) : statSync(join(dir, entry.name)).size), 0);
}

function recordedSets(corpus) {
  const sets = [];
  const subdirs = (dir) => readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  for (const agent of subdirs(corpus)) for (const version of subdirs(join(corpus, agent))) for (const session of subdirs(join(corpus, agent, version))) {
    const file = join(corpus, agent, version, session, 'events.jsonl');
    if (!existsSync(file)) continue;
    sets.push({ ref: `${agent}/${version}/${session}`, payloads: readFileSync(file, 'utf8').split('\n').filter((line) => line.trim()).length });
  }
  return sets;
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
  assert.equal(size.bytes, bytes, 'corpus check measures the bytes the corpus holds');
  assert.ok(size.limit <= MB200, `corpus check holds the corpus to at most 200 MB, not ${size.limit} bytes`);
  const over = stdout.split('\n').filter((line) => line.startsWith('FAIL') && line.includes('200 MB'));
  assert.deepEqual(over, [], 'corpus check finds the corpus within 200 MB');
});

test('#47.3f704ae4 a corpus of 200 MB or more fails the preflight\'s corpus check, naming the 200 MB limit', { timeout: 900_000 }, () => { // deadline: a copy of the corpus and one corpus check over it
  const scratch = mkdtempSync(join(tmpdir(), 'corpus-47-'));
  try {
    const copy = join(scratch, 'corpus');
    cpSync(CORPUS, copy, { recursive: true });
    const pad = join(copy, 'pad.bin');
    cpSync(join(CORPUS, 'README.md'), pad);
    truncateSync(pad, MB200);
    const bytes = walk(copy);
    assert.ok(bytes >= MB200, `the planted corpus is ${bytes} bytes`);
    const { status, lines, stdout } = corpusCommand(['check', '--corpus', copy]);
    const size = lines.find((line) => line.type === 'size');
    assert.equal(size?.bytes, bytes, `corpus check measures the planted corpus's ${bytes} bytes: ${stdout.slice(-2000)}`);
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

test('#47.3f704ae4 the corpus replays fully in under 2 minutes: five timed runs of node scripts/corpus.mjs replay after a warm-up, judged by judgeLimit on the cores left idle', { timeout: 3_600_000 }, async (t) => { // deadline: six full replays, each bounded at ten minutes
  const bench = await load('scripts/benchmark.mjs');
  const sets = recordedSets(CORPUS);
  const total = sets.reduce((sum, set) => sum + set.payloads, 0);
  assert.ok(total > 0, 'the corpus holds recorded payloads');
  const runs = [];
  const idle = [];
  const loads = [];
  for (let index = 0; index < WARM + RUNS; index++) {
    const start = loadavg()[0];
    const mark = bench.idleMark();
    const t0 = performance.now();
    const { lines, stdout, stderr } = corpusCommand(['replay']);
    const ms = performance.now() - t0;
    const cores = bench.idleSince(mark);
    const end = loadavg()[0];
    const payloads = lines.filter((line) => line.type === 'payload');
    const perSession = new Map();
    for (const line of payloads) perSession.set(line.session, (perSession.get(line.session) ?? 0) + 1);
    const short = sets.filter((set) => (perSession.get(set.ref) ?? 0) !== set.payloads).map((set) => `${set.ref}: ${perSession.get(set.ref) ?? 0} of ${set.payloads}`);
    assert.deepEqual(short.slice(0, 5), [], `run ${index}: the replay maps every recorded payload of every set (${short.length} sets short)`);
    assert.equal(payloads.length, total, `run ${index}: the replay maps all ${total} recorded payloads`);
    assert.ok(lines.some((line) => line.type === 'summary'), `run ${index}: the replay runs to its end: ${(stdout + stderr).slice(-2000)}`);
    if (index < WARM) continue;
    runs.push(ms);
    idle.push(cores);
    loads.push({ start, end });
  }
  const machine = bench.fingerprint();
  const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const shown = `full replay of ${total} payloads in ${sets.length} sets, limit ${LIMIT_MS} ms: ${runs.map((ms) => ms.toFixed(0)).join(', ')} ms; idle ${JSON.stringify(idle)} thousandths of a core; one-minute load ${loads.map(({ start, end }) => `${start.toFixed(1)}→${end.toFixed(1)}`).join(', ')} on ${cpus().length} cores; ${String(machine.model)} ${String(machine.chip)} macOS ${String(machine.macosBuild)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`#47.3f704ae4 ${shown}`);
  assert.notEqual(verdict.status, 'BLOCKED', `BLOCKED: ${shown}`);
  if (verdict.status === 'INCONCLUSIVE') { t.skip(`INCONCLUSIVE: ${shown}`); return; }
  assert.equal(verdict.status, 'PASS', `FAIL: ${shown}`);
});
