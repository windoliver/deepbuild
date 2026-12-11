// #195.d0a5fda4's readings, one per mode, each the last stdout line as JSON: `pack` times atlas.pack on 200 tiles of
// 16 px into a 512 px atlas, `transitions` times tiles.transitions on floor, wall and water with corners_and_sides
// (47 tiles for each of three pairs), each as the hub runs its tool; `checks` times pixel.grid, tiles.coverage and
// sprite.frames from check/pixel.mjs, each on one sheet. A run that doesn't do the work exits 1.
import { pathToFileURL } from 'node:url';
import {
  MASKS, PIXEL_CHECKS, RIM, atlasJob, basePng, hex, rgbaPng, runTool, spritePng, tileNames, toolFor, transitionsJob,
} from './fixtures.ts';

const PAIRS = [['floor', 'wall'], ['floor', 'water'], ['wall', 'water']];
const fail = (why) => { console.error(why); process.exit(1); };

async function timedTool(kind, job, done) {
  const t = await toolFor(kind);
  if (typeof t === 'string') fail(t);
  const r = runTool(t, job.params, job.inputs);
  if (r.status !== 0 || r.refused !== null || !done(r.outputs)) fail(`${kind} didn't do the work: exit ${r.status}, ${r.refused ?? r.stderr}`);
  return Math.round(r.ms * 1000) / 1000;
}

const mode = process.argv[2];
if (mode === 'pack') {
  const names = tileNames(200);
  const job = atlasJob(names, names.map((_, k) => spritePng(k)), [16, 16], 512);
  console.log(JSON.stringify({ ms: await timedTool('atlas.pack', job, (o) => Boolean(o.atlas && o.index)) }));
} else if (mode === 'transitions') {
  const bases = { floor: basePng('floor', 1951, 16, 16), wall: basePng('wall', 1952, 16, 16), water: basePng('water', 1953, 16, 16) };
  const job = transitionsJob(bases, PAIRS, 'corners_and_sides', 195);
  console.log(JSON.stringify({ ms: await timedTool('tiles.transitions', job, (o) => Boolean(o.tiles) && JSON.parse(o.tiles.toString('utf8')).length === 141) }));
} else if (mode === 'checks') {
  const m = await import(pathToFileURL(PIXEL_CHECKS).href);
  const palette = RIM.map(hex);
  const sheet = rgbaPng(512, 512, (x, y) => [...RIM[((x >> 4) + (y >> 4) * 3) % RIM.length], 255]);
  const strip = rgbaPng(512, 64, (x, y) => {
    const f = x >> 6, lx = x & 63;
    return lx >= 16 + (f % 2) && lx < 48 + (f % 2) && y >= 12 && y < 60 ? [...RIM[(lx + y + f) % RIM.length], 255] : [0, 0, 0, 0];
  });
  const index = Object.fromEntries(PAIRS.flatMap(([a, b]) => MASKS.corners_and_sides.map((k) => `${a}.${b}.${k}`)).map((n, k) => [n, k]));
  const time = (f) => { const t0 = performance.now(); const out = f(); const ms = performance.now() - t0; if (!Array.isArray(out)) fail('a pixel check returned no list'); return Math.round(ms * 1000) / 1000; };
  console.log(JSON.stringify({
    'pixel.grid': time(() => m.gridHolds([{ name: 'sheet', bytes: sheet }], palette, 16)),
    'tiles.coverage': time(() => m.coverageHolds(index, 'corners_and_sides', PAIRS)),
    'sprite.frames': time(() => m.framesHold(strip, palette, { drift: 1, loop: true })),
  }));
} else {
  fail('budget-run.mjs pack | transitions | checks');
}
