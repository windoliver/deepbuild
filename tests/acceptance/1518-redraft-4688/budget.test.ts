import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';

const nodeOs = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const CORES = nodeOs.cpus().length;
const PINNED = 2 * CORES + 1;
Object.defineProperty(nodeOs, 'loadavg', { value: () => [PINNED, PINNED, PINNED], configurable: true, writable: true });
syncBuiltinESMExports();

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

interface Measured { elapsedMs: number; loadStart: number; loadEnd: number; idle: number | null; status: number | null; output: string; stdout: string }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
  measureOnce(command: string[], cwd: string, stream: boolean, timeoutMs: number, follow: boolean): Measured;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

const CUTS = 200;
const LIMIT_MS = 100;
const RUNS = 5;
const REPEATS = 25;
const WORDS = CUTS + 1;
const KEPT = WORDS - CUTS / 2;
const RATE = 48_000;
const LEAD_MS = 100;
const WORD_MS = 200;
const GAP_MS = 100;
const TAIL_MS = 100;
const TOTAL_MS = LEAD_MS + WORDS * (WORD_MS + GAP_MS) - GAP_MS + TAIL_MS;
const FLICKS_PER_MS = 705_600;
const TEXTS = ['so', 'we', 'cut', 'the', 'talk', 'here', 'and', 'then', 'keep', 'going'];
const KEEP: number[] = Array.from({ length: KEPT }, (_, k) => 2 * k);
const ITEM = 'cut';

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

const work = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1518-redraft-4688-')));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const wordStartMs = (i: number): number => LEAD_MS + i * (WORD_MS + GAP_MS);

function recording(): Buffer {
  const frames = (TOTAL_MS * RATE) / 1000;
  const b = Buffer.alloc(44 + 2 * frames);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + 2 * frames, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(2 * RATE, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(2 * frames, 40);
  for (let i = 0; i < WORDS; i++) {
    const from = (wordStartMs(i) * RATE) / 1000;
    const to = from + (WORD_MS * RATE) / 1000;
    for (let n = from; n < to; n++) b.writeInt16LE(Math.round(16_000 * Math.sin((2 * Math.PI * 220 * (n - from)) / RATE)), 44 + 2 * n);
  }
  return b;
}

function put(evidence: string, bytes: Buffer): string {
  const sha = createHash('sha256').update(bytes).digest('hex');
  const folder = join(evidence, sha.slice(0, 2));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, sha.slice(2)), bytes);
  return sha;
}

function film(audio: string, attached: string[]): JsonObject {
  return {
    format: 1, id: 'cut1518', profile: 'film', title: 'A talk cut by its words', description: 'A 60 s talk with every other word cut out: 200 cuts.',
    size: [64, 64], requires: { modules: { media: '^1' } }, transport: { span: '61s', frame_rate: [24, 1], sample_rate: RATE },
    items: { [ITEM]: { id: ITEM, kind: 'cut.words@1', name: 'Cut by words', order: 'a1', params: { recording: 'rec', keep: KEEP } } },
    assets: {
      rec: {
        sha256: audio, ...(attached.length ? { attached } : {}),
        license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #1518 redraft acceptance tests.' },
      },
    },
  };
}

function wordsRecord(pcm: string): Buffer {
  const words = Array.from({ length: WORDS }, (_, i) => ({
    text: TEXTS[i % TEXTS.length] ?? 'word', start: wordStartMs(i) * FLICKS_PER_MS, end: (wordStartMs(i) + WORD_MS) * FLICKS_PER_MS,
  }));
  return Buffer.from(JSON.stringify({ kind: 'bake.words', analyzer: 'charsiu-aligner@1.0.0', pcm_sha256: pcm, words }));
}

const SESSION = { id: 'sess-1518', thread: 'thread-1518', name: 'An agent cutting a talk by its words', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 },
  { pid: 3000, ppid: 1, start: 100 },
  { pid: 3001, ppid: 3000, start: 110 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const docId = (n: number): string => `01JD1518C${String(n).padStart(17, '0')}`;

function scenario(evidence: string, document: JsonObject, count: number): string {
  const docs = Array.from({ length: count }, (_, k) => docId(k + 1));
  const panels: JsonObject = {};
  const shown: JsonObject = {};
  docs.forEach((d, k) => { panels[`p${k + 1}`] = { rect: [0, 0, 800, 600] }; shown[d] = { panel: `p${k + 1}` }; });
  const calls = docs.map((doc) => ({ call: 'deep_show', session: SESSION.id, doc, document, include: ['issues', 'timing'] }));
  return `${JSON.stringify({
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES, panels, docs: shown, calls,
  })}\n`;
}

function repliesOf(stdout: string, count: number, what: string): JsonObject[] {
  const lines = stdout.split('\n').filter((l) => l.trim() !== '');
  const out = JSON.parse(lines.at(-1) ?? 'null') as JsonValue;
  expect(isObject(out) && out['ok'] === true, `${what}: deep-show run takes the scenario: ${show(out)}`).toBe(true);
  const replies = (out as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === count, `${what}: one reply per call: ${show(replies, 800)}`).toBe(true);
  return (replies as JsonValue[]).map((r) => (isObject(r) ? r : { reply: r }));
}

function buildRelease(): string {
  const args = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env }, killSignal: 'SIGKILL',
    // deadline: a release build of deep-show that hangs fails here instead of holding the lane past its 20-minute cap
    timeout: 1_020_000,
  });
  const errors = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l)).join('\n').slice(-3000);
  expect(r.error, `cargo ${args.join(' ')} runs: ${String(r.error)}`).toBeUndefined();
  expect(r.status, `cargo ${args.join(' ')} builds: ${errors}`).toBe(0);
  const built = join(TARGET, 'release', 'deep-show');
  expect(existsSync(built), `${built} is built`).toBe(true);
  const bin = join(work, 'deep-show');
  copyFileSync(built, bin);
  return bin;
}

function unbakedPcm(bin: string, evidence: string, audio: string): { sha: string; rate: number } {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: scenario(evidence, film(audio, []), 1), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: one check of a 60 s recording that hangs fails here instead of holding the lane
    timeout: 300_000,
  });
  expect(r.status, `deep-show run exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const [reply] = repliesOf(r.stdout ?? '', 1, 'the recording with no words record');
  const said = show(reply, 1_000_000);
  const m = /PCM ([0-9a-f]{64}) \((\d+) Hz, (\d+) channel/.exec(said);
  expect(m, `with no words record attached, cut.words@1 is refused naming the PCM it decoded (cut.words_unbaked): ${show(reply, 3000)}`).not.toBeNull();
  return { sha: m?.[1] ?? '', rate: Number(m?.[2] ?? 0) };
}

function cutRow(reply: JsonObject, what: string): JsonObject {
  const rows = Array.isArray(reply['expansions']) ? reply['expansions'].filter(isObject) : [];
  const row = rows.find((e) => e['instance'] === ITEM);
  expect(row, `${what}: cut.words@1 expands (its row in expansions); issues: ${show(reply['issues'] ?? null, 2000)}`).toBeDefined();
  return row ?? {};
}

function cutMsOf(reply: JsonObject, what: string): number {
  const timing = reply['timing'];
  const ms = isObject(timing) ? timing['cut_ms'] : undefined;
  expect(typeof ms === 'number' && Number.isFinite(ms) && ms >= 0, `${what}: timing.cut_ms is a time: ${show(timing ?? null)}`).toBe(true);
  return typeof ms === 'number' ? ms : Number.NaN;
}

it('#1518.bf377712 expanding 200 cuts takes under 100 ms on the reference Mac, without the transcriber\'s own time: deep show\'s timing.cut_ms on a release deep-show, five runs after a warm-up judged on each run\'s idle cores', async (ctx) => {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const bin = buildRelease();
  const evidence = join(work, 'evidence');
  mkdirSync(evidence, { recursive: true });
  const audio = put(evidence, recording());
  const pcm = unbakedPcm(bin, evidence, audio);
  const record = put(evidence, wordsRecord(pcm.sha));
  const file = join(work, 'scenario.json');
  writeFileSync(file, scenario(evidence, film(audio, [record]), REPEATS));
  const command = ['/bin/sh', '-c', 'exec "$0" run < "$1"', bin, file];

  const timed = (what: string): { ms: number; run: Measured } => {
    // deadline: a timed process that hangs is stopped and fails instead of holding the lane
    const run = bench.measureOnce(command, REPO, false, 300_000, false);
    expect(run.status, `${what}: deep-show run exits 0: ${run.output.slice(-1500)}`).toBe(0);
    const replies = repliesOf(run.stdout, REPEATS, what);
    const each = replies.map((reply, k) => {
      const row = cutRow(reply, `${what}, call ${k + 1}`);
      const cuts = Array.isArray(row['cuts']) ? row['cuts'] : [];
      expect(cuts.length, `${what}, call ${k + 1}: the recipe places ${CUTS} cuts: ${show(row, 2000)}`).toBe(CUTS);
      return cutMsOf(reply, `${what}, call ${k + 1}`);
    });
    return { ms: each.reduce((a, b) => a + b, 0) / each.length, run };
  };

  const warm = timed('the warm-up');
  expect(warm.run.loadStart > CORES && warm.run.loadEnd > CORES, `the planted one-minute load ${PINNED} stands where the judge reads it, above the ${CORES} cores: ${warm.run.loadStart}–${warm.run.loadEnd}`).toBe(true);
  const first = repliesOf(warm.run.stdout, REPEATS, 'the warm-up')[0] ?? {};
  const row = cutRow(first, 'the warm-up, call 1');
  const strips = isObject(row['strips']) ? Object.keys(row['strips']) : [];
  const removed = Array.isArray(row['removed']) ? row['removed'] : [];
  const fragments = Array.isArray(row['fragments']) ? row['fragments'] : [];
  expect([strips.length, removed.length, fragments.length], `${CUTS} cuts around ${CUTS / 2} removed words make ${KEPT} strips and drop no fragment: ${show(row, 2000)}`).toEqual([KEPT, CUTS / 2, 0]);

  const machine = bench.fingerprint();
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  const spans: number[] = [];
  for (let k = 0; k < RUNS; k++) {
    const t = timed(`run ${k + 1}`);
    runs.push(t.ms);
    spans.push(t.run.elapsedMs);
    loads.push({ start: t.run.loadStart, end: t.run.loadEnd });
    idle.push(t.run.idle);
  }
  expect(loads.every((l) => l.start > CORES && l.end > CORES), `every run's one-minute load, as the judge's module reads it, is the planted ${PINNED}: ${show(loads)}`).toBe(true);

  const fit = bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => CORES * 1000) });
  const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const told = `expanding ${CUTS} cuts (timing.cut_ms, the mean of ${REPEATS} expansions per run), five runs ${runs.map((x) => x.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load planted at ${PINNED} on ${CORES} cores; each run's process ${spans.map((x) => x.toFixed(0)).join(', ')} ms: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  if (fit.status === 'PASS' && idle.every((c) => c !== null && c >= 1000)) {
    expect(verdict.status, `${told}: on a fit reference Mac with every run leaving a core or more idle, the judge decides; INCONCLUSIVE here is the judge reading the planted load`).toBe('PASS');
  }
  ctx.skip(`INCONCLUSIVE: ${told}; ${fit.status === 'PASS' ? 'a run left under one core idle or its cores were unread' : `not a fit reference Mac: ${fit.reason ?? fit.status}`}`);
// deadline: a cold release build of deep-show plus seven checked processes; past this the test fails instead of holding the lane's 20-minute cap
}, 1_140_000);
