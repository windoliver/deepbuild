import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ID = '#224.e2f417bd';
const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const BIN = join(REPO, 'target', 'release', 'deep-show');
const FLICKS = 705_600_000;
const DOC = '01JB224B000000000000000002';
const LIMIT_MS = 2;
const RUNS = 5;
const ROUNDS = 4;
const GRID = 128;
const LENGTH_REL = 1e-4;
const ON_FORMULA_M = 1e-9;
const U = [-Math.PI / 2, Math.PI / 2];
const V = [-1, 1];
const FAMILY = {
  x: 'cos(theta) * sinh(v) * sin(u) + sin(theta) * cosh(v) * cos(u)',
  y: '-cos(theta) * sinh(v) * cos(u) + sin(theta) * cosh(v) * sin(u)',
  z: 'u * cos(theta) + v * sin(theta)',
};
const ENTRIES = [1, 2, 3, 4].map((k) => ({ t: Math.round((k / 4) * FLICKS), theta: (Math.PI / 8) * k }));
const TRACK = ENTRIES.map((e, i) => ({ t: e.t, seq: i + 1, control: 'theta', value: e.theta, writer: 'you', player: 1 }));
const FAMILY_PARAMS = { fn: FAMILY, u: U, v: V, vars: { theta: 'controls/theta/value' }, tolerance: 1e-5, max: [GRID, GRID] };
const familyDocument = (description, extra, params) => ({
  format: 1, profile: 'scene', title: 'The family', description,
  size: [480, 360], camera: 'cam', requires: { modules: { scene3d: '^1' } }, ...extra,
  controls: { theta: { kind: 'slider', class: 'document', label: 'θ', role: 'slider', range: [0, Math.PI / 2], default: 0 } },
  items: {
    cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [3, 2.5, 4], target: [0, 0, 0], fov: 40 } },
    family: { id: 'family', name: 'family', order: 'a001', kind: 'surface@1', params },
  },
});
const TIMED = familyDocument('The helicoid-to-catenoid family on a slider.', { budget: { class: 'figure' } }, FAMILY_PARAMS);
const MARKED = familyDocument('The helicoid-to-catenoid family on a slider, its lines u = 0 and v = 0 marked.', {},
  { ...FAMILY_PARAMS, grid_lines: { u: 2, v: 2, stroke: { role: 'ink', width: 1.5 } } });
const SESSIONS = { s1: { thread: 'thread-alpha', name: 'Claude Code: surfaces', process: { pid: 4100, start: 1_000 } } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];
const geometry = (extra) => ({ call: 'geometry', doc: DOC, items: ['family'], track: TRACK, ...extra });

function build() {
  const run = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 3_000_000 }); // deadline: a cold release build of deep-show takes tens of minutes at most
  if (run.error) throw Error(`BLOCKED cargo could not run: ${run.error.message}`);
  if (run.status !== 0) throw Error(`BLOCKED cargo build --locked --release -p deep-show failed:\n${run.stderr.slice(-3000)}`);
  if (!existsSync(BIN)) throw Error('BLOCKED the build left no target/release/deep-show');
}

function show(document, calls) {
  const evidence = mkdtempSync(join(os.tmpdir(), 'deep-224-family-'));
  try {
    const line = { evidence, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'main' } },
      calls: [{ call: 'deep_show', session: 's1', doc: DOC, document }, ...calls] };
    const out = spawnSync(BIN, ['run'], { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 }); // deadline: one deep-show run of a few hundred frames and builds
    if (out.error) throw Error(`BLOCKED deep-show run did not run: ${out.error.message}`);
    assert.equal(out.status, 0, `FAIL deep-show run exited ${out.status}: ${out.stderr.slice(-2000)}`);
    const answer = JSON.parse(out.stdout.trim().split('\n').at(-1));
    assert.equal(answer.ok, true, `FAIL deep-show answered ${JSON.stringify(answer).slice(0, 1500)}`);
    assert.equal(answer.replies[0]?.outcome, 'presented', `FAIL the family wasn't presented: ${JSON.stringify(answer.replies[0]).slice(0, 1500)}`);
    return answer.replies.slice(1).map((reply, k) => {
      const row = reply.items?.[0];
      assert.ok(row?.positions, `FAIL geometry call ${k + 1} answered no mesh: ${JSON.stringify(reply).slice(0, 1500)}`);
      assert.equal(row.positions.length, GRID * GRID, `FAIL geometry call ${k + 1} built ${row.positions.length} vertices, not a ${GRID} × ${GRID} grid`);
      return row;
    });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function vertexHash(row) {
  const h = createHash('sha256');
  h.update(Buffer.from(Float64Array.from(row.positions.flat()).buffer));
  h.update(Buffer.from(Uint32Array.from(row.indices).buffer));
  return h.digest('hex');
}

function offFormula(row, theta) {
  let worst = 0;
  row.positions.forEach((p, i) => {
    const u = U[0] + row.uv0[i][0] * (U[1] - U[0]);
    const v = V[0] + row.uv0[i][1] * (V[1] - V[0]);
    const want = [
      Math.cos(theta) * Math.sinh(v) * Math.sin(u) + Math.sin(theta) * Math.cosh(v) * Math.cos(u),
      -Math.cos(theta) * Math.sinh(v) * Math.cos(u) + Math.sin(theta) * Math.cosh(v) * Math.sin(u),
      u * Math.cos(theta) + v * Math.sin(theta),
    ];
    worst = Math.max(worst, Math.hypot(p[0] - want[0], p[1] - want[1], p[2] - want[2]));
  });
  return worst;
}

function markedLengths(row) {
  const lines = row.grid_lines ?? [];
  const at = (dir) => lines.filter((l) => l[dir] === 0);
  assert.equal(lines.length, 2, `FAIL the family marks ${lines.length} curves, not the two at u = 0 and v = 0: ${JSON.stringify(lines.map(({ edges, ...l }) => ({ ...l, edges: edges.length })))}`);
  return ['u', 'v'].map((dir) => {
    const [line] = at(dir);
    assert.ok(line, `FAIL no marked curve at ${dir} = 0`);
    assert.equal(line.edges.length, GRID - 1, `FAIL the curve at ${dir} = 0 runs along ${line.edges.length} edges, not ${GRID - 1}`);
    return line.edges.reduce((sum, [a, b]) => {
      const [p, q] = [row.positions[a], row.positions[b]];
      return sum + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    }, 0);
  });
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function fitReference(machine) {
  const { references } = await import(join(REPO, 'scripts/benchmark.mjs'));
  return references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)
    && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
}

function spreadMixed(runs) {
  const margin = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / LIMIT_MS);
  return !runs.every((r) => r <= LIMIT_MS) && !runs.every((r) => r > LIMIT_MS * (1 + margin));
}

test(`${ID} the helicoid-to-catenoid family on a θ slider rebuilds a 128 × 128 grid within 2 ms on the reference Mac, a seek to a slider entry gives the vertex hash of playing to it, and its two marked curves keep their lengths within 1e-4 relative`, { timeout: 5_400_000 }, async (t) => { // deadline: a release build, four played films and six timed deep-show processes
  const realLoadavg = os.loadavg;
  const cores = os.cpus().length;
  const pinned = cores + 8;
  os.loadavg = () => [pinned, pinned, pinned];
  syncBuiltinESMExports();
  t.after(() => { os.loadavg = realLoadavg; syncBuiltinESMExports(); });
  const { fingerprint, idleMark, idleSince, judgeLimit } = await import(join(REPO, 'scripts/benchmark.mjs'));

  build();

  const seekPlay = show(MARKED, [geometry({ t: 0 }), ...ENTRIES.flatMap((e) => [geometry({ t: e.t }), geometry({ t: e.t, play: { fps: 60 } })])]);
  const start = seekPlay[0];
  const startLengths = markedLengths(start);
  const hashes = [vertexHash(start)];
  console.log(`${ID} θ 0: vertex hash ${hashes[0]}; marked lengths u = 0 ${startLengths[0]}, v = 0 ${startLengths[1]}`);
  ENTRIES.forEach((e, k) => {
    const [seek, play] = [seekPlay[1 + 2 * k], seekPlay[2 + 2 * k]];
    const [seekHash, playHash] = [vertexHash(seek), vertexHash(play)];
    const off = offFormula(seek, e.theta);
    const lengths = [markedLengths(seek), markedLengths(play)];
    console.log(`${ID} entry ${k + 1} at ${e.t / FLICKS} s, θ ${e.theta}: seek hash ${seekHash}, play hash ${playHash}; farthest vertex off the family at θ ${off} m; marked lengths seek ${lengths[0]}, play ${lengths[1]}`);
    assert.ok(off <= ON_FORMULA_M, `FAIL a seek to entry ${k + 1} (${e.t / FLICKS} s) isn't the family at θ = ${e.theta}: a vertex is ${off} m off it`);
    assert.equal(playHash, seekHash, `FAIL playing to entry ${k + 1} (${e.t / FLICKS} s) gives vertex hash ${playHash}, and a seek to it ${seekHash}`);
    assert.ok(!hashes.includes(seekHash), `FAIL entry ${k + 1} (${e.t / FLICKS} s) has the vertex hash of an earlier θ: the slider didn't move the family`);
    hashes.push(seekHash);
    lengths.forEach((pair, side) => pair.forEach((length, c) => {
      const rel = Math.abs(length - startLengths[c]) / startLengths[c];
      assert.ok(rel <= LENGTH_REL, `FAIL the marked curve at ${'uv'[c]} = 0, ${side ? 'played' : 'sought'} to entry ${k + 1} (θ ${e.theta}), is ${length} long, ${rel} relative from its ${startLengths[c]} at θ 0, over ${LENGTH_REL}`);
    }));
  });

  const timedCalls = Array.from({ length: ROUNDS }, () => ENTRIES.map((e) => geometry({ t: e.t, timings: true }))).flat();
  const once = () => show(TIMED, timedCalls).map((row, k) => {
    assert.ok(Number.isFinite(row.build_ms), `FAIL timed geometry call ${k + 1} answered no build_ms`);
    return row.build_ms;
  });
  once();
  const before = fingerprint();
  const runs = [];
  const loads = [];
  const idle = [];
  for (let r = 0; r < RUNS; r++) {
    const loadStart = os.loadavg()[0];
    const mark = idleMark();
    const builds = once();
    idle.push(idleSince(mark));
    loads.push({ start: loadStart, end: os.loadavg()[0] });
    runs.push(median(builds));
    console.log(`${ID} run ${r + 1}: median rebuild ${runs[r]} ms of ${builds.length} builds [${builds.map((ms) => ms.toFixed(3)).join(', ')}]; cores idle ${idle[r] === null ? 'unread' : idle[r] / 1000}; planted 1-minute load ${loads[r].start} at its start, ${loads[r].end} at its end, on ${cores} cores`);
  }
  const after = fingerprint();
  console.log(`${ID} machine ${JSON.stringify(before)} (after: ${JSON.stringify(after)})`);

  for (const machine of [before, after]) {
    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    console.log(`${ID} ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
    if (verdict.status === 'BLOCKED') throw Error(`BLOCKED ${verdict.reason}`);
    assert.notEqual(verdict.status, 'FAIL', `FAIL all five median rebuilds [${runs.join(', ')}] ms are over ${LIMIT_MS} ms by more than the ${((verdict.margin ?? 0) * 100).toFixed(1)}% margin`);
    if (verdict.status === 'INCONCLUSIVE') {
      const unloaded = idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
      assert.ok(!((await fitReference(machine)) && unloaded && !spreadMixed(runs)), `FAIL the judge read the load: on a fit reference Mac with every run's idle at or above one core (${JSON.stringify(idle)}), at a planted one-minute load of ${pinned} on ${cores} cores, judgeLimit read INCONCLUSIVE: ${verdict.reason}`);
      t.skip(`INCONCLUSIVE ${verdict.reason}; median rebuild per run [${runs.join(', ')}] ms`);
      return;
    }
    assert.equal(verdict.status, 'PASS');
  }
});
