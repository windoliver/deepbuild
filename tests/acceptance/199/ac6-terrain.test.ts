import { describe, expect, it } from 'vitest';
import { agentDoc } from '../2017/helpers.ts';
import { world } from '../2009/helpers.ts';
import { errorsOf, physicsOn, prebuild } from '../927/helpers.ts';
import { LAND, landHeight } from './fixtures.ts';
import { HD, chunkOf, chunksOf, focalPx, local, select } from './formula.ts';
import { ITEM, SLOW, arr, chunkRow, decodePng, frameAt, framesOf, isObject, namedFile, none, obj, plateItem, requireMetal, runGpu, sceneDoc, shown, useBin, useFolder, viewCall, type JsonObject } from './helpers.ts';
import { FLYOVER, LAND_VIEW, MIB, flyover, landDoc, useBuilt } from './terrain.ts';

prebuild();
const gpu = useBin('deep-gpu');
const folder = useFolder();
const land = useBuilt('heightmap');
const MOST_SAMPLES = 4097;
const QUANTUM = 0.05;
const PLATE = 'land_plate';
const BATCH = 50;

function groundPoints(): [number, number][] {
  const [dx, dz] = [LAND_VIEW.target[0] - LAND_VIEW.eye[0], LAND_VIEW.target[2] - LAND_VIEW.eye[2]];
  const length = Math.hypot(dx, dz);
  const snap = (v: number): number => Math.round(v / LAND.spacing) * LAND.spacing;
  return Array.from({ length: 20 }, (_, k) => {
    const [along, aside] = [1500 + k * 1700, (k % 2 === 0 ? 1 : -1) * k * 90];
    return [snap(LAND_VIEW.eye[0] + (dx * along - dz * aside) / length), snap(LAND_VIEW.eye[2] + (dz * along + dx * aside) / length)];
  });
}

describe('#199.150f8b20 the 64 km heightmap draws through a plate whose heights are chunks', () => {
  it('#199.150f8b20 chunks.build splits the 16,385 × 16,385 samples into height tiles whose bounds cover the 64 km, and the plate draws the chunks the formula selects', () => {
    requireMetal();
    const { w, tree } = land();
    expect(tree.tree.payload, 'the tree\'s payload kind').toBe('height_tile');
    const [lo, hi] = tree.tree.root.bounds;
    const [o, span] = [tree.tree.origin, LAND.half];
    expect([lo[0] + o[0], lo[2] + o[2], hi[0] + o[0], hi[2] + o[2]].map(Math.round), 'the root\'s bounds on the ground, in the heightmap\'s metres').toEqual([-span, -span, span, span]);
    const leaves = chunksOf(tree.tree).filter((c) => c.children.length === 0);
    const wide = leaves.filter((c) => Math.max(c.bounds[1][0] - c.bounds[0][0], c.bounds[1][2] - c.bounds[0][2]) > (MOST_SAMPLES - 1) * LAND.spacing + 1e-3);
    expect(wide.map((c) => c.id), 'full-detail tiles wider than 4,097 samples at 4 m').toEqual([]);
    const out = folder();
    const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: landDoc(tree.tree, tree.sha), store: w.store, frames: 1, capture: 'every' })]);
    const row = chunkRow(frameAt(framesOf(reply!, 'the plate'), 0, 'the plate'), ITEM, 'the plate');
    const want = select(tree.tree, local(LAND_VIEW.eye, tree.tree.origin), focalPx(HD)).selected;
    expect(row.selected, 'the chunks the plate selects against the formula\'s').toEqual(want);
    expect(row.drawn, 'the chunks the plate draws').toEqual(want);
    expect(want.length, 'the view selects more than the root').toBeGreaterThan(1);
  }, SLOW);

  it('#199.150f8b20 at 20 sampled ground points the drawn height equals the heightmap\'s within the error of the selected tile there', () => {
    requireMetal();
    const { w, tree } = land();
    const out = folder();
    const points = groundPoints();
    const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: landDoc(tree.tree, tree.sha), store: w.store, frames: 1, more: { ground_points: { item: ITEM, at: points.map(([x, z]) => [x - tree.tree.origin[0], z - tree.tree.origin[2]]) } } })]);
    const frame = frameAt(framesOf(reply!, 'the plate'), 0, 'the plate');
    const rows = arr(frame['ground_points'], 'the frame\'s ground_points').map((r, k) => obj(r, `ground_points[${k}]`));
    expect(rows.length, 'one reading per point asked').toBe(points.length);
    const selected = select(tree.tree, local(LAND_VIEW.eye, tree.tree.origin), focalPx(HD)).selected;
    const failures = points.flatMap(([x, z], k) => {
      const row = rows[k]!;
      const chunk = typeof row['chunk'] === 'number' ? chunkOf(tree.tree, row['chunk']) : undefined;
      const at = `point ${k} at [${x}, ${z}]`;
      if (!chunk || typeof row['y'] !== 'number') return [`${at}: the reading names no chunk of the tree or no height: ${shown(row)}`];
      const [px, pz] = [x - tree.tree.origin[0], z - tree.tree.origin[2]];
      const inside = px >= chunk.bounds[0][0] && px <= chunk.bounds[1][0] && pz >= chunk.bounds[0][2] && pz <= chunk.bounds[1][2];
      const off = Math.abs(row['y'] + tree.tree.origin[1] - landHeight(x, z));
      return [
        ...(selected.includes(chunk.id) && inside ? [] : [`${at}: chunk ${chunk.id} is ${selected.includes(chunk.id) ? 'selected but doesn\'t cover the point' : 'not what the formula selects there'}`]),
        ...(off <= chunk.error + QUANTUM ? [] : [`${at}: drawn at ${row['y']} m, ${off.toFixed(3)} m from the heightmap's ${landHeight(x, z).toFixed(3)} m, past chunk ${chunk.id}'s error of ${chunk.error} m`]),
      ];
    });
    none(failures, 'the drawn heights at the 20 ground points');
  }, SLOW);

  it('#199.150f8b20 a chunked plate named as a physics shape is refused, naming the plate', () => {
    const { tree } = land();
    const scene = agentDoc(sceneDoc('land-collides', {
      items: { [PLATE]: plateItem(tree.sha) }, eye: LAND_VIEW.eye, target: LAND_VIEW.target, far: LAND_VIEW.far,
      extra: {
        worlds: {
          rocks: world({
            contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 } }, shapes: { surface: { kind: 'mesh', from: { item: PLATE } } },
            bodies: { surface: { kind: 'static', shapes: [{ shape: 'surface', contact_material: 'ground' }] } },
          }),
        },
      },
    }));
    const [reply] = physicsOn([{ call: 'check', scene, world: 'rocks' }]);
    const errors = errorsOf(reply, 'the check of the world whose shape names the chunked plate');
    const naming = errors.filter((e) => JSON.stringify(e.raw).includes(PLATE) && /chunk/i.test(JSON.stringify(e.raw).split(PLATE).join('')));
    expect(naming.map((e) => e.raw), `an error names ${PLATE} as a chunked plate; the errors were ${shown(errors.map((e) => e.raw) as JsonObject[])}`).not.toEqual([]);
  }, SLOW);
});

describe('#199.f75c3350 no object-ID holes over the flyover', () => {
  it('#199.f75c3350 over 300 frames of the 64 km flyover, no object-ID pixel lacks a terrain ID while its four neighbors carry one', () => {
    requireMetal();
    const { w, tree } = land();
    const doc = flyover(tree.tree, tree.sha, 512 * MIB);
    const holes: string[] = [];
    let covered = 0;
    for (let from = 0; from < FLYOVER.frames; from += BATCH) {
      const out = folder();
      const [reply] = runGpu(gpu(), out, [viewCall(out, { doc, store: w.store, fps: FLYOVER.fps, from, frames: BATCH, capture: 'every', targets: ['ids'] })]);
      const frames = framesOf(reply!, 'the flyover\'s object IDs');
      for (let n = from; n < from + BATCH; n++) {
        const frame = frameAt(frames, n, 'the flyover\'s object IDs');
        const picks = isObject(frame['picks']) ? frame['picks'] : {};
        const terrain = new Set(Object.entries(picks).filter(([, item]) => String(item).split('#')[0] === ITEM).map(([id]) => Number(id)));
        const image = decodePng(namedFile(out, frame['ids'], 'png', `frame ${n}'s object IDs`));
        const { width, height, rgba } = image;
        const on = new Uint8Array(width * height);
        for (let p = 0; p < on.length; p++) on[p] = terrain.has(rgba[p * 4]! + 256 * rgba[p * 4 + 1]! + 65536 * rgba[p * 4 + 2]! + 16777216 * rgba[p * 4 + 3]!) ? 1 : 0;
        for (let y = 1; y + 1 < height; y++) {
          for (let x = 1; x + 1 < width; x++) {
            const p = y * width + x;
            covered += on[p]!;
            if (!on[p] && on[p - 1] && on[p + 1] && on[p - width] && on[p + width] && holes.length < 40) holes.push(`frame ${n}: the pixel [${x}, ${y}] carries no terrain ID and its four neighbors do`);
          }
        }
      }
    }
    expect(covered, 'pixels carrying a terrain ID over the 300 frames').toBeGreaterThan(FLYOVER.frames * 100_000);
    none(holes, 'holes in the terrain\'s object IDs');
  }, SLOW);
});
