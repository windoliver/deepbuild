import assert from 'node:assert/strict';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { after, test } from 'node:test';
import { BAYS, EDGES, LANES, VEHICLES, pair, pathItems, quickest } from './graph.mjs';
import { dropBin, live, logicBin } from './logic.mjs';
import { RATE, SEARCHES, fleetIdleProgram, fleetProgram, fleetWrites, routeIdleProgram, routeProgram, routeWrites } from './programs.mjs';

const require = createRequire(import.meta.url);
const os = require('node:os');
const CORES = os.cpus().length;
const PINNED = CORES + 4;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit, references } = await import('../../../scripts/benchmark.mjs');

const ID = '#981.7c601cf2';
const STEP_LIMIT_US = 200;
const SEARCH_LIMIT_US = 100;
const WARM = 600;
const RUNS = 5;
const LEAST_STEPS = 240;
const LEAST_MS = 400;
const MOST_STEPS = 4000;
const SPAN = Math.ceil((WARM + RUNS * MOST_STEPS + 2) / RATE);

after(dropBin);

const show = (v) => JSON.stringify(v)?.slice(0, 1500);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const fit = (m) => references.some((r) => ['model', 'chip', 'memoryBytes'].every((k) => m?.[k] === r[k]))
  && m?.power === 'ac' && m?.lowPowerMode === false && m?.thermalState === 'nominal' && Boolean(m?.macosBuild);

async function reference(s) {
  const r = await s.call({ call: 'first_party' });
  assert.equal(r.ok, true, `first_party lists the build's first-party packs: ${show(r)}`);
  const pack = (r.packs ?? []).find((p) => p?.interfaces?.['lanes@1']);
  assert.ok(pack, `a first-party pack declares lanes@1: ${show((r.packs ?? []).map((p) => `${p?.name}@${p?.version}`))}`);
  const libs = Object.entries(pack.libs ?? {}).filter(([, e]) => Array.isArray(e?.implements) && e.implements.includes('lanes@1'));
  assert.equal(libs.length, 1, `the pack declaring lanes@1 carries one library implementing it: ${show(pack.libs)}`);
  const [name, entry] = libs[0];
  assert.equal(typeof r.assets?.[entry.asset], 'string', `first_party carries ${name}'s object ${entry.asset}`);
  return { link: { name, asset: entry.asset }, assets: r.assets };
}

function piece(item, program, writes, ref) {
  const params = { program: program.sha, step_rate: RATE, writes, lanes: LANES, links: [ref.link], budget: { fuel: 10_000_000, memory: 8 } };
  return { seed: 981, packs: [], items: { ...pathItems(), [item]: { kind: 'logic@1', params } }, assets: { ...ref.assets, [program.sha]: program.b64 } };
}

async function open(s, p, what) {
  const v = await s.call({ call: 'view', piece: p, track: [], span: SPAN });
  assert.equal(v.ok, true, `${what}: the piece checks and its view opens: ${show(v)}`);
  return v.session;
}

async function frame(s, session, k, what) {
  const f = await s.call({ call: 'frame', session, seek: k / RATE });
  const said = show({ ok: f.ok, code: f.code, what: f.what, at: f.at, steps: f.steps, traps: f.traps });
  assert.deepEqual([f.ok, f.steps, f.at, f.traps ?? []], [true, 1, k + 1, []], `${what}: the frame at ${k}/${RATE} s runs step ${k} alone and traps nothing: ${said}`);
  assert.ok(Number.isFinite(f.eval_ns) && f.eval_ns >= 0, `${what}: the frame of step ${k} reports eval_ns: ${said}`);
  assert.ok(f.draws && typeof f.draws === 'object', `${what}: the frame of step ${k} reports its draws`);
  return { us: f.eval_ns / 1000, draws: f.draws };
}

function numbers(draws, key, count, what) {
  const v = draws[key];
  assert.ok(Array.isArray(v) && v.length === count && v.every((x) => typeof x === 'number' && Number.isFinite(x)), `${what} draws ${key} as ${count} numbers: ${show(v)}`);
  return v;
}

async function timedRuns(s, work, idle, onStep) {
  let k = 0;
  for (; k < WARM; k += 1) {
    await frame(s, work, k, 'warm-up, the timed item');
    await frame(s, idle, k, 'warm-up, the idle item');
  }
  const runs = [];
  const loads = [];
  const idleCores = [];
  const steps = [];
  for (let r = 0; r < RUNS; r += 1) {
    const w = [];
    const i = [];
    const start = os.loadavg()[0];
    const mark = idleMark();
    const t0 = performance.now();
    while (w.length < MOST_STEPS && (w.length < LEAST_STEPS || performance.now() - t0 < LEAST_MS)) { // deadline: a run lasts at least LEAST_MS so the cores' idle reading resolves (the judge's 100 ms floor), and at most MOST_STEPS steps
      const a = await frame(s, work, k, `run ${r + 1}, the timed item`);
      onStep(k, a.draws, r);
      w.push(a.us);
      i.push((await frame(s, idle, k, `run ${r + 1}, the idle item`)).us);
      k += 1;
    }
    idleCores.push(idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] });
    runs.push(median(w) - median(i));
    steps.push(w.length);
  }
  return { runs, loads, idle: idleCores, steps };
}

test(`${ID} 50 vehicles on a graph of 400 edges step in under 0.2 ms a step`, { timeout: 3_600_000 }, async (t) => { // deadline: a cold cargo release build of deep-logic, 600 warm-up steps and five timed runs of two items
  const items = pathItems();
  assert.equal(Object.keys(items).length, EDGES, 'the floor holds 400 path items');
  assert.equal(LANES.graph.paths.length, EDGES, 'the lane graph names all 400 paths as its edges');
  const built = logicBin();
  assert.equal(built.error, '', `deep-logic builds: ${built.error}`);
  const s = live(built.bin);
  try {
    const ref = await reference(s);
    const work = await open(s, piece('fleet', fleetProgram(), fleetWrites, ref), 'the fleet');
    const idle = await open(s, piece('fleet', fleetIdleProgram(), fleetWrites, ref), 'the idle fleet');
    const moved = Array.from({ length: RUNS }, () => new Set());
    const sent = Array.from({ length: RUNS }, () => new Set());
    const { runs, loads, idle: idleCores, steps } = await timedRuns(s, work, idle, (k, draws, r) => {
      const what = `the fleet's step ${k}`;
      assert.deepEqual(numbers(draws, 'fleet.counts', 2, what), [VEHICLES, EDGES], `${what}: the library's state holds 50 vehicles placed on a graph of 400 edges`);
      const state = numbers(draws, 'fleet.state', VEHICLES, what);
      assert.ok(state.every((x) => x === 0 || x === 1 || x === 2), `${what}: each of the 50 vehicles is parked, driving or waiting: ${show(state)}`);
      state.forEach((x, n) => { if (x !== 0) sent[r].add(n); });
      numbers(draws, 'fleet.speed', VEHICLES, what).forEach((v, n) => { if (v > 0) moved[r].add(n); });
    });
    sent.forEach((m, r) => assert.equal(m.size, VEHICLES, `run ${r + 1}: every one of the 50 vehicles was out on its route, driving or waiting, at some step of it; ${m.size} were (${moved[r].size} drove)`));
    moved.forEach((m, r) => assert.ok(m.size >= 1, `run ${r + 1}: the fleet moved during it, ${m.size} vehicles drove`));
    const machine = fingerprint();
    const verdict = judgeLimit({ limit: STEP_LIMIT_US, runs, fingerprint: machine, loads, idle: idleCores });
    const said = show({ verdict, runs, idle: idleCores, loads, steps, machine });
    assert.ok(loads.every((l) => l.start > CORES && l.end > CORES), `the one-minute load the judge was given reads above the ${CORES} cores: ${show(loads)}`);
    if (verdict.status === 'INCONCLUSIVE' && !(fit(machine) && idleCores.every((c) => Number.isFinite(c) && c >= 1000))) {
      t.skip(`INCONCLUSIVE: not a fit reference Mac, or a run left under one core idle: ${said}`);
      return;
    }
    assert.equal(verdict.status, 'PASS', `a step of 50 vehicles on 400 edges, less an idle item's, is under ${STEP_LIMIT_US} µs in all five runs: ${said}`);
  } finally {
    s.stop();
  }
});

test(`${ID} a route search on that graph takes under 0.1 ms`, { timeout: 3_600_000 }, async (t) => { // deadline: a cold cargo release build of deep-logic, 600 warm-up steps and five timed runs of two items
  const built = logicBin();
  assert.equal(built.error, '', `deep-logic builds: ${built.error}`);
  const s = live(built.bin);
  try {
    const ref = await reference(s);
    const work = await open(s, piece('routes', routeProgram(), routeWrites, ref), 'the route searches');
    const idle = await open(s, piece('routes', routeIdleProgram(), routeWrites, ref), 'the idle route item');
    const { runs: perStep, loads, idle: idleCores, steps } = await timedRuns(s, work, idle, (k, draws) => {
      const what = `the route searches' step ${k}`;
      const times = numbers(draws, 'routes.times', SEARCHES, what);
      times.forEach((x, i) => {
        const [from, to] = pair(k, i);
        assert.ok(from !== to && from < BAYS && to < BAYS, `${what}: search ${i} is between two bays`);
        assert.ok(Math.abs(x - quickest(from, to)) < 1e-6, `${what}: search ${i}, bay ${from} to bay ${to}, finds the quickest route, ${quickest(from, to)} s: ${x}`);
      });
    });
    const runs = perStep.map((us) => us / SEARCHES);
    const machine = fingerprint();
    const verdict = judgeLimit({ limit: SEARCH_LIMIT_US, runs, fingerprint: machine, loads, idle: idleCores });
    const said = show({ verdict, runs, idle: idleCores, loads, steps, machine });
    assert.ok(loads.every((l) => l.start > CORES && l.end > CORES), `the one-minute load the judge was given reads above the ${CORES} cores: ${show(loads)}`);
    if (verdict.status === 'INCONCLUSIVE' && !(fit(machine) && idleCores.every((c) => Number.isFinite(c) && c >= 1000))) {
      t.skip(`INCONCLUSIVE: not a fit reference Mac, or a run left under one core idle: ${said}`);
      return;
    }
    assert.equal(verdict.status, 'PASS', `a route search on the 400-edge graph, ${SEARCHES} a step less an idle item's step, is under ${SEARCH_LIMIT_US} µs in all five runs: ${said}`);
  } finally {
    s.stop();
  }
});
