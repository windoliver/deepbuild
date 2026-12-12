import assert from 'node:assert/strict';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { after, before, test } from 'node:test';
import {
  BOIDS, MEMORY_PAGES, MIB, PROGRAMS, ROWS, WRITTEN_PAGES, buildLogic, countOf, driver, dropBuild, median, piece, show,
} from './helpers.mjs';

const CORES = os.cpus().length;
const PLANTED = CORES + 1;
os.loadavg = () => [PLANTED, PLANTED, PLANTED];
syncBuiltinESMExports();
const bench = await import('../../../scripts/benchmark.mjs');

const RUNS = 5;
const STEPS = 400;
const CHUNKS = 12;
const FRAMES = 600;
const WARM = 12;
const HOVERS = 400;
const SETTLE = 120;
const BAKE_STEPS = 4800;
const EVERY = 60;

let built;
before(() => {
  built = buildLogic();
}, { timeout: 3_700_000 }); // deadline: a cold release build of deep-logic
after(() => dropBuild(built));

const binary = () => {
  if (built?.error) assert.fail(`BLOCKED: ${built.error}`);
  return built.bin;
};

const ok = (r, what) => {
  assert.equal(r.reply?.ok, true, `${what} answers ok: ${show(r.reply)}`);
  return r.reply;
};

const fit = (m) => bench.references.some((r) => ['model', 'chip', 'memoryBytes'].every((k) => m?.[k] === r[k]))
  && m?.power === 'ac' && m?.lowPowerMode === false && m?.thermalState === 'nominal' && Boolean(m?.macosBuild);

async function five(once) {
  await once();
  const runs = [];
  const idle = [];
  const loads = [];
  const notes = [];
  for (let r = 0; r < RUNS; r++) {
    const start = os.loadavg()[0];
    const mark = bench.idleMark();
    const { value, note } = await once();
    idle.push(bench.idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] });
    runs.push(Math.max(0, value));
    notes.push(`run ${r + 1}: ${note}`);
  }
  return { runs, idle, loads, notes };
}

function judged(t, limit, reading, what) {
  const machine = bench.fingerprint();
  const result = bench.judgeLimit({ limit, runs: reading.runs, fingerprint: machine, loads: reading.loads, idle: reading.idle });
  const shown = `runs ${reading.runs.map((x) => x.toFixed(4)).join(', ')} ms; idle ${JSON.stringify(reading.idle)} thousandths of a core; one-minute load planted at ${PLANTED} on ${CORES} cores; ${reading.notes.join('; ')}`;
  const allIdle = reading.idle.every((x) => Number.isFinite(x) && x >= 1000);
  if (result.status === 'INCONCLUSIVE' && !(fit(machine) && allIdle)) {
    t.skip(`INCONCLUSIVE: ${result.reason}; ${shown}`);
    return;
  }
  assert.equal(result.status, 'PASS', `${what} under ${limit} ms in each of five runs: judgeLimit reads ${result.status}${result.reason ? `: ${result.reason}` : ''}; ${shown}`);
}

const view = async (d, pc, span = 60) => String(ok(await d.call({ call: 'view', piece: pc, track: [], span }), 'view').session);

const shots = (p) => piece(p, 'shots', { writes: { k: { type: 'i32' } }, emits: { hit: { fields: { x: 'f64' }, max_per_step: ROWS } } });

test("#548.154ef157 64 occurrence rows add under 0.05 ms to a step, against the same item's twin that emits none", { timeout: 1_800_000 }, async (t) => { // deadline: six runs of 4,800 steps a side
  const bin = binary();
  const d = driver(bin);
  try {
    const rows = async (p) => ok(await d.call({ call: 'bake', piece: shots(p), steps: 4, track: [] }), 'bake').occurrences?.shots;
    const emitted = await rows(PROGRAMS.emitter64);
    const none = await rows(PROGRAMS.emitter0);
    assert.ok(Array.isArray(emitted) && emitted.length > 0 && emitted.length % ROWS === 0, `the timed item emits ${ROWS} rows a step: its bake's occurrences read ${show(emitted)}`);
    assert.equal(countOf(none ?? []), 0, `its twin emits none: ${show(none)}`);
  } finally {
    await d.stop();
  }
  const reading = await five(async () => {
    const run = driver(bin);
    try {
      const open = async (p) => String(ok(await run.call({ call: 'open', piece: shots(p), track: [] }), 'open').session);
      const sessions = [await open(PROGRAMS.emitter64), await open(PROGRAMS.emitter0)];
      for (const s of sessions) ok(await run.call({ call: 'step', session: s, to: 59 }), 'step');
      const at = [59, 59];
      const ms = [0, 0];
      for (let c = 0; c < CHUNKS; c++) {
        for (const i of c % 2 ? [1, 0] : [0, 1]) {
          const r = await run.call({ call: 'step', session: sessions[i], to: at[i] + STEPS });
          ok(r, 'step');
          ms[i] += r.ms;
          at[i] += STEPS;
        }
      }
      const n = CHUNKS * STEPS;
      return { value: (ms[0] - ms[1]) / n, note: `${ROWS} rows ${(ms[0] / n).toFixed(4)} ms a step, none ${(ms[1] / n).toFixed(4)} ms` };
    } finally {
      await run.stop();
    }
  });
  judged(t, 0.05, reading, `${ROWS} occurrence rows add to a step`);
});

test("#548.154ef157 per frame: drawing 1,000 vec3 elements of a linear write adds under 0.1 ms, an idle item on the turn clock adds no work and a piece that uses none of these gains none", { timeout: 1_800_000 }, async (t) => { // deadline: six runs of 1,200 live frames
  const bin = binary();
  const d = driver(bin);
  try {
    const writes = { k: { type: 'i32' } };
    const turn = await view(d, piece(PROGRAMS.plain, 'turns', { clock: 'on_input', writes }));
    const plain = await view(d, piece(PROGRAMS.plain, 'plain', { writes }));
    const empty = await view(d, { seed: 548, items: {} });
    const frames = { turn: [], plain: [], empty: [] };
    let early;
    for (let f = 0; f < 120; f++) {
      frames.turn.push(ok(await d.call({ call: 'frame', session: turn, play: true }), 'frame'));
      frames.plain.push(ok(await d.call({ call: 'frame', session: plain, play: true }), 'frame'));
      frames.empty.push(ok(await d.call({ call: 'frame', session: empty, play: true }), 'frame'));
      if (f === 9) early = ok(await d.call({ call: 'baked', session: turn }), 'baked');
    }
    const late = ok(await d.call({ call: 'baked', session: turn }), 'baked');
    const busy = (list, want) => list.flatMap((r, f) => (f >= 2 && (r.steps !== want.steps || r.previews !== 0 || r.blends !== 0)
      ? [`frame ${f + 1}: steps ${show(r.steps)}, previews ${show(r.previews)}, blends ${show(r.blends)}`] : []));
    assert.deepEqual(busy(frames.turn, { steps: 0 }), [], 'an idle item on the turn clock runs no step, no preview and no blend in any frame after its first step');
    assert.equal(countOf(late.steps), countOf(early.steps), `an idle turn-clock item's session records no step from frame 10 to frame 120: ${countOf(early.steps)} then ${countOf(late.steps)}`);
    assert.equal(late.bake, early.bake, 'and its bake gains nothing from frame 10 to frame 120');
    assert.deepEqual(busy(frames.plain, { steps: 1 }), [], 'a 60 Hz item that uses none of these runs its one step a frame and no preview or blend');
    assert.deepEqual(frames.empty.flatMap((r, f) => (r.steps !== 0 || r.eval_ns !== 0 ? [`frame ${f + 1}: steps ${show(r.steps)}, eval_ns ${show(r.eval_ns)}`] : [])), [], 'a piece with no logic steps nothing and spends nothing simulating');
  } finally {
    await d.stop();
  }
  const swarm = (interpolate) => piece(PROGRAMS.swarm, 'swarm', { step_rate: 10, writes: { pos: { type: 'vec3', count: BOIDS, ...(interpolate ? { interpolate } : {}) } } });
  const blended = [[], []];
  const reading = await five(async () => {
    const run = driver(bin);
    try {
      const views = [await view(run, swarm('linear')), await view(run, swarm(null))];
      const ms = [[], []];
      for (let f = 0; f < FRAMES; f++) {
        for (const i of f % 2 ? [1, 0] : [0, 1]) {
          const r = await run.call({ call: 'frame', session: views[i], play: true });
          const reply = ok(r, 'frame');
          blended[i].push(reply.blends);
          if (f >= WARM) ms[i].push(r.ms);
        }
      }
      return { value: median(ms[0]) - median(ms[1]), note: `linear ${median(ms[0]).toFixed(4)} ms a frame, held ${median(ms[1]).toFixed(4)} ms` };
    } finally {
      await run.stop();
    }
  });
  assert.equal(Math.max(...blended[0]), BOIDS, `the linear swarm's frames blend its ${BOIDS} vec3 elements: blends read ${show([...new Set(blended[0])])}`);
  assert.deepEqual([...new Set(blended[1])], [0], 'the held swarm blends nothing');
  judged(t, 0.1, reading, `drawing ${BOIDS} vec3 elements of a linear write adds to a frame`);
});

test("#548.154ef157 a preview of a 4 MiB state takes under 1 ms: a frame whose hover changes, less a still frame, with no step in either", { timeout: 1_800_000 }, async (t) => { // deadline: six runs of 801 live frames
  const bin = binary();
  const big = piece(PROGRAMS.big, 'big', { writes: { k: { type: 'i32' } }, preview: { reads: ['place.hover'], writes: { seen: { type: 'i32' } } } }, { place: { kind: 'point' } });
  const counts = { change: new Set(), still: new Set(), steps: new Set(), traps: [] };
  const reading = await five(async () => {
    const run = driver(bin);
    try {
      const s = await view(run, big);
      let last = ok(await run.call({ call: 'frame', session: s, play: true }), 'frame');
      for (let n = 0; n < SETTLE && (last.steps !== 0 || last.stale !== false); n++) last = ok(await run.call({ call: 'frame', session: s }), 'frame');
      assert.ok(last.steps === 0 && last.stale === false, `the paused view has run every step its playhead needs within ${SETTLE} still frames, before any frame is timed: ${show({ steps: last.steps, stale: last.stale, at: last.at, want: last.want })}`);
      const change = [];
      const still = [];
      for (let n = 0; n < HOVERS; n++) {
        const a = await run.call({ call: 'frame', session: s, hover: { place: n % 2 ? [3, 4] : [5, 6] } });
        const b = await run.call({ call: 'frame', session: s });
        for (const [r, list, key] of [[a, change, 'change'], [b, still, 'still']]) {
          const reply = ok(r, 'frame');
          list.push(r.ms);
          counts[key].add(reply.previews);
          counts.steps.add(reply.steps);
          counts.traps.push(...(reply.traps ?? []));
        }
      }
      return { value: median(change) - median(still), note: `hover change ${median(change).toFixed(4)} ms a frame, still ${median(still).toFixed(4)} ms` };
    } finally {
      await run.stop();
    }
  });
  assert.deepEqual([...counts.change], [1], 'each frame whose hover changed ran one preview');
  assert.deepEqual([...counts.still], [0], 'each still frame ran none');
  assert.deepEqual([...counts.steps], [0], 'no timed frame ran a step');
  assert.deepEqual(counts.traps, [], 'no preview trapped');
  judged(t, 1, reading, 'a preview of a 4 MiB state');
});

test("#548.154ef157 a checkpoint of 3 written pages of a 32 MiB memory takes under 0.5 ms", { timeout: 1_800_000 }, async (t) => { // deadline: six bakes of 4,800 steps of a 32 MiB item
  const bin = binary();
  const pages = piece(PROGRAMS.pages3, 'pages3', { writes: { sum: { type: 'i32' } }, budget: { memory: 32 }, checkpoint: { every: EVERY, budget: 512 * MIB } });
  const seen = [];
  const reading = await five(async () => {
    const run = driver(bin);
    try {
      const bake = ok(await run.call({ call: 'bake', piece: pages, steps: BAKE_STEPS, track: [] }), 'bake');
      const list = bake.ring?.pages3?.checkpoints;
      assert.ok(Array.isArray(list), `the bake reports its ring's checkpoints: ${show(bake.ring)}`);
      const paged = list.filter((c) => c.whole === false && Array.isArray(c.pages) && c.pages.length === WRITTEN_PAGES.length);
      assert.ok(paged.length >= 20, `the ring keeps at least 20 checkpoints of ${WRITTEN_PAGES.length} written pages: ${show(list.map((c) => ({ step: c.step, whole: c.whole, pages: c.pages?.length })))}`);
      seen.push(...paged.map((c) => show(c.pages)));
      for (const c of paged) assert.ok(Number.isFinite(c.ns) && c.ns > 0, `checkpoint at step ${c.step} reports its store time: ${show(c)}`);
      const ms = paged.map((c) => c.ns / 1e6);
      return { value: median(ms), note: `${paged.length} checkpoints of ${WRITTEN_PAGES.length} pages, median ${median(ms).toFixed(4)} ms, slowest ${Math.max(...ms).toFixed(4)} ms` };
    } finally {
      await run.stop();
    }
  });
  assert.deepEqual([...new Set(seen)], [show(WRITTEN_PAGES)], `the timed checkpoints hold pages ${show(WRITTEN_PAGES)} of the ${MEMORY_PAGES}-page memory, the ones each step writes`);
  judged(t, 0.5, reading, `a checkpoint of ${WRITTEN_PAGES.length} written pages of a 32 MiB memory`);
});
