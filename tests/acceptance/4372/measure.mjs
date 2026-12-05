import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';
import { dropScene } from '../../../benchmarks/drop.mjs';
import { gameState } from '../../../benchmarks/game-state.mjs';
import { FRAMES, HEAVY, REPO, binary, boxId, edited, heavyScene, lines, soloScene, ulid } from './helpers.mjs';

const RUNS = 5;
const PATCHES = 200;

const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1];

function fiveAfterWarmUp(once) {
  once();
  const runs = [], idle = [], loads = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0], mark = idleMark();
    runs.push(once());
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
  }
  return { runs, idle, loads };
}

const heapOf = (reply) => {
  const r = reply?.reading;
  if (!Number.isFinite(r?.heap)) return null;
  return r.heap + (r.gauges ?? []).filter((g) => g.on === 'heap').reduce((s, g) => s + g.bytes, 0);
};

function heavyRun(evidence, document) {
  const { alpha } = HEAVY;
  const patch = (k) => ({
    call: 'deep_show', session: alpha.session, doc: HEAVY.doc, include: ['timing'],
    patch: { patch: ulid(k + 1), doc: HEAVY.doc, base: k, reason: 'a value patch', ops: [{ op: 'set', id: boxId('alpha', k + 1), path: `items/${boxId('alpha', k + 1)}/at/pos`, value: [((k + 1) % 100) - 50, 30, -24] }] },
  });
  const undo = (j) => ({ call: 'deep_show', session: alpha.session, doc: HEAVY.doc, include: ['timing'], undo: { patch: ulid(PATCHES + j + 1), of: ulid(PATCHES - j) } });
  const calls = [
    { call: 'frames', doc: HEAVY.doc, count: 2, step: '1f', pixels: false },
    { call: 'footprint' },
    ...Array.from({ length: PATCHES }, (_, k) => patch(k)),
    ...Array.from({ length: PATCHES }, (_, j) => undo(j)),
    { call: 'footprint' },
    { call: 'deep_show', session: alpha.session, doc: HEAVY.solo, document: soloScene(document) },
    { call: 'frames', doc: HEAVY.solo, count: FRAMES, step: '1f', pixels: false },
  ];
  const scenario = {
    evidence,
    sessions: { [alpha.session]: { thread: alpha.thread, name: 'Alpha', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 720] }, solo: { rect: [0, 0, 1280, 720] } },
    docs: { [HEAVY.doc]: { panel: 'main', document }, [HEAVY.solo]: { panel: 'solo' } },
    calls,
  };
  const answer = lines(binary('deep-show'), ['run'], [scenario]).answers[0];
  if (answer.ok !== true) throw Error(`deep-show run refused the heavy scene: ${JSON.stringify(answer).slice(0, 2000)}`);
  const r = answer.replies;
  const patches = r.slice(2, 2 + PATCHES);
  const undos = r.slice(2 + PATCHES, 2 + 2 * PATCHES);
  const unapplied = [...patches, ...undos].map((x, i) => [i, x]).filter(([, x]) => x.outcome !== 'applied').map(([i, x]) => `${i < PATCHES ? `patch ${i + 1}` : `undo ${i - PATCHES + 1}`}: ${x.outcome} ${JSON.stringify(x.issues ?? x).slice(0, 300)}`);
  const applyMs = patches.map((x) => x.timing?.apply_ms);
  const [before, after] = [heapOf(r[1]), heapOf(r[2 + 2 * PATCHES])];
  const shown = r.at(-2);
  if (shown?.outcome !== 'presented') unapplied.push(`the one-writer heavy.scene: ${shown?.outcome} ${JSON.stringify(shown?.issues ?? shown).slice(0, 400)}`);
  const frames = r.at(-1)?.frames ?? [];
  return {
    unapplied,
    patch_p95_ms: applyMs.every(Number.isFinite) ? p95(applyMs) : null,
    patch_timing_missing: applyMs.filter((v) => !Number.isFinite(v)).length,
    heap_growth_mib: before === null || after === null ? null : (after - before) / 2 ** 20,
    frames: frames.map((f, k) => ({ frame: k, allocs: f.allocs, ran: f.ran, json_values: f.json_values })),
    frames_reply: frames.length ? undefined : JSON.stringify(r.at(-1)).slice(0, 600),
  };
}

function mergeMs(document) {
  const moved = (who, layerName) => edited(document, Array.from({ length: PATCHES }, (_, k) => [boxId(who, k), ['at', 'pos'], [k % 100 - 50, 40, layerName === 'alpha' ? -30 : 30]]));
  const line = JSON.stringify({ base: document, a: moved('alpha', 'alpha'), b: moved('bravo', 'bravo') });
  const timed = (n) => {
    const out = lines(binary('deep-canvas'), ['merge'], Array.from({ length: n }, () => line));
    for (const [i, a] of out.answers.entries()) if (a.outcome !== 'merged') throw Error(`merge ${i + 1} answered ${JSON.stringify(a).slice(0, 600)}`);
    return out.ms;
  };
  return (timed(6) - timed(1)) / 5;
}

function heavy() {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-4372-heavy-'));
  try {
    const document = heavyScene(evidence);
    const details = [];
    const session = fiveAfterWarmUp(() => { const run = heavyRun(evidence, document); details.push(run); return run; });
    const merge = fiveAfterWarmUp(() => mergeMs(document));
    const timedDetails = details.slice(1);
    return {
      fingerprint: fingerprint(),
      items: Object.keys(document.items).length,
      patch_p95_ms: { runs: timedDetails.map((d) => d.patch_p95_ms), idle: session.idle, loads: session.loads },
      heap_growth_mib: { runs: timedDetails.map((d) => d.heap_growth_mib), idle: session.idle, loads: session.loads },
      merge_ms: merge,
      unapplied: timedDetails.flatMap((d) => d.unapplied),
      patch_timing_missing: timedDetails.reduce((s, d) => s + d.patch_timing_missing, 0),
      frames: timedDetails.map((d) => d.frames),
      frames_reply: timedDetails.map((d) => d.frames_reply).find(Boolean),
    };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function peakMb(bin, args, input) {
  const r = spawnSync('/usr/bin/time', ['-l', bin, ...args], { input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw Error(`${bin} ${args.join(' ')} exited ${r.status ?? r.signal}: ${String(r.stderr).slice(-2000)}`);
  const bytes = Number(/(\d+)\s+maximum resident set size/.exec(r.stderr)?.[1]);
  if (!Number.isFinite(bytes)) throw Error(`/usr/bin/time printed no maximum resident set size: ${String(r.stderr).slice(-600)}`);
  return { stdout: r.stdout, mb: bytes / 2 ** 20 };
}

function drop() {
  const scene = dropScene();
  scene.transport = { ...scene.transport, span: '10s' };
  const bin = binary('play_bake', join('release', 'examples'));
  const readings = fiveAfterWarmUp(() => {
    const { stdout, mb } = peakMb(bin, ['play'], JSON.stringify(scene));
    if (!stdout.includes('"ok":true')) throw Error(`play_bake answered ${stdout.slice(0, 1500)}`);
    return mb;
  });
  return { fingerprint: fingerprint(), peak_mb: readings };
}

function fedInstancer() {
  const peaks = [];
  const once = (bin, args, line) => {
    const path = binary(bin, 'release');
    if (bin === 'deep-gpu') {
      const { stdout, mb } = peakMb(path, args, `${JSON.stringify(line)}\n`);
      peaks.push(mb);
      return JSON.parse(stdout.trim().split('\n').at(-1));
    }
    const out = spawnSync(path, args, { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (out.status !== 0) throw Error(`${bin} ${args.join(' ')} exited ${out.status}: ${out.stderr.slice(-2000)}`);
    return JSON.parse(out.stdout.trim().split('\n').at(-1));
  };
  let readings;
  const runs = (measureOnce) => {
    readings = fiveAfterWarmUp(() => { const before = peaks.length; measureOnce(); return peaks.slice(before).reduce((a, b) => Math.max(a, b), 0); });
    return [];
  };
  gameState({ root: REPO, release: () => ({}), once, runs });
  return { fingerprint: fingerprint(), peak_mb: readings };
}

const modes = { heavy, drop, 'fed-instancer': fedInstancer };
const mode = process.argv[2];
if (!modes[mode]) {
  console.error(`usage: measure.mjs <${Object.keys(modes).join(' | ')}>`);
  process.exit(2);
}
console.log(JSON.stringify(modes[mode]()));
