import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const LANE = fileURLToPath(new URL('../scripts/truth-lane.mjs', import.meta.url));
const WHOLE = { pixels: 0, first: null };

const RENDERER = `#!/usr/bin/env node
import { appendFileSync, readFileSync } from 'node:fs';
const { traced_on: on, log } = JSON.parse(readFileSync(new URL('scene.json', import.meta.url), 'utf8'));
const { calls } = JSON.parse(readFileSync(0, 'utf8'));
let finals = 0;
const answers = {
  adapter: () => ({ adapter: { name: 'this GPU', driver: '1' } }),
  seed_noise: () => ({ items: [{ item: 'ball', variance: 0 }] }),
  material_albedo: () => ({ raster: [null, null, null], traced: [0.5, 0.5, 0.5] }),
  view3d: (call) => {
    if (call.store) appendFileSync(log, call.store + '\\n');
    const slab = { paths: 8, reflected: { share: [null, 0.5, 0.5], error: [1, 1, 1] }, transmitted: { share: [0.5, 0.5, 0.5], error: [1, 1, 1] } };
    const receipt = { final: { samples: 4096, adapters: [{ name: on[finals++] ?? 'this GPU' }], match: [], slab } };
    return { frames: [{ final: 'a', linear: 'b', ids: 'c', picks: { 1: 'sphere' } }], ...(call.receipt ? { receipt } : {}) };
  },
};
console.log(JSON.stringify({ replies: calls.map((call) => answers[call.call](call)) }));
`;
const READER = `#!/usr/bin/env node
import { readFileSync } from 'node:fs';
const { raster, others } = JSON.parse(readFileSync(new URL('scene.json', import.meta.url), 'utf8'));
const { also = {} } = JSON.parse(readFileSync(0, 'utf8'));
const mean = raster.pixels ? null : 1;
console.log(JSON.stringify({
  not_finite: { raster, traced: ${JSON.stringify(WHOLE)}, ...Object.fromEntries(Object.keys(also).map((name) => [name, others])) }, masks: {}, frames: {}, failing: '/x', frame: { ssim: mean, delta_e: mean },
  regions: {
    lit: { pixels: 9, fraction: 1, delta_e: mean }, shadow_band: { pixels: 9, ssim: mean },
    sphere: { pixels: 9, fraction: 1, delta_e: mean, linear: { raster: [mean, mean, mean], traced: [1, 1, 1] } },
  },
}));
`;

const SPHERES = { document: 'parity/truth/spheres.json' };
const METAL = { document: 'parity/truth/metal.json', lobe: 'metal' };
const SLAB = { document: 'parity/truth/slab.json', beam: true };

function lane(t, { row = SPHERES, ...scene }) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-truth-lane-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const [bin, log] = [join(dir, 'debug'), join(dir, 'stores')];
  mkdirSync(bin);
  writeFileSync(join(bin, 'package.json'), '{"type":"module"}');
  const run = (more = {}) => {
    writeFileSync(log, '');
    const held = { build: '1', traced_on: [], raster: WHOLE, others: WHOLE, ...scene, ...more };
    writeFileSync(join(bin, 'scene.json'), JSON.stringify({ ...held, log }));
    for (const [name, text] of Object.entries({ 'deep-gpu': `${RENDERER}// build ${held.build}\n`, 'deep-oracle': READER })) {
      writeFileSync(join(bin, name), text);
      chmodSync(join(bin, name), 0o755);
    }
    const fixture = { name: 'row', samples: 4096, size: 512, 'render.noise': { flat_variance_max: 1 }, ...row };
    writeFileSync(join(dir, 'suite.json'), JSON.stringify({ lanes: { truth: {} }, fixtures: [fixture] }));
    const request = { suite: join(dir, 'suite.json'), store: join(dir, 'store'), fixture: 'row' };
    const env = { ...process.env, CARGO_TARGET_DIR: dir };
    const { stdout, stderr } = spawnSync(process.execPath, [LANE], { input: JSON.stringify(request), encoding: 'utf8', env });
    assert.ok(stdout, `the lane answers: ${stderr}`);
    return { ...JSON.parse(stdout), stores: new Set(readFileSync(log, 'utf8').trim().split('\n')) };
  };
  return run;
}

test('raster light that is not a number fails the row, naming where it starts', (t) => {
  const { verdict, reason } = lane(t, { raster: { pixels: 3, first: [10, 20] } })();
  assert.equal(verdict, 'FAIL');
  assert.match(reason, /3 pixels in raster hold light that isn't a number, the first at 10, 20/);
});

test('light that is not a number in a frame the row is judged by fails it, naming that frame', (t) => {
  const others = { pixels: 2, first: [1, 2] };
  const [lit, metal] = [SPHERES, METAL].map((row) => lane(t, { row, others })().reason);
  assert.match(lit, /2 pixels of the reference's second seed hold light that isn't a number, the first at 1, 2/);
  assert.match(lit, /2 pixels of the reference without its sun hold/);
  assert.match(metal, /2 pixels of the reference without its metal hold/);
  assert.match(metal, /2 pixels in raster without its metal hold/);
});

test('an albedo that is not a number fails the row, naming the part, the roughness and the angle', (t) => {
  const { verdict, reason } = lane(t, { row: METAL })();
  assert.equal(verdict, 'FAIL');
  assert.match(reason, /the metal at roughness 0\.05 and 0°, red, in raster: albedo isn't a number/);
});

test('a share of light that is not a number fails the slab, naming its color and thickness', (t) => {
  const { verdict, reason } = lane(t, { row: SLAB })();
  assert.equal(verdict, 'FAIL');
  assert.match(reason, /red: the reflected share through [\d.]+ mm isn't a number/);
});

test('a reference is kept for the build that traced it and for no other', (t) => {
  const run = lane(t, {});
  const [first, again, rebuilt] = [run(), run(), run({ build: '2' })];
  assert.equal(first.verdict, 'PASS', first.reason);
  assert.equal(first.stores.size, 1);
  assert.deepEqual(again.stores, first.stores);
  assert.notDeepEqual(rebuilt.stores, first.stores);
});

test('any reference traced on another GPU leaves the row undecided', (t) => {
  const { verdict, reason } = lane(t, { traced_on: ['this GPU', 'another GPU'] })();
  assert.equal(verdict, 'INCONCLUSIVE');
  assert.match(reason, /traced on another GPU and this run draws on this GPU/);
});
