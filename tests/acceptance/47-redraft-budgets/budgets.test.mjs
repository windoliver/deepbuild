import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CORPUS = join(REPO, 'adapters/corpus');
const SCRIPT = join(REPO, 'scripts/corpus.mjs');
const LIMIT_MS = 120_000;
const WARM = 1;
const RUNS = 5;

const load = (path) => import(pathToFileURL(join(REPO, path)).href);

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

test('#47.3f704ae4 the corpus replays fully in under 2 minutes: five timed runs of node scripts/corpus.mjs replay after a warm-up, judged by judgeLimit on the cores left idle', { timeout: 3_900_000 }, async (t) => { // deadline: six full replays, each bounded at ten minutes, and the corpus read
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
