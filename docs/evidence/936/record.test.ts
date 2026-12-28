import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, hubShowing, input as control, picture, pixelHash, playheadAt, presentationOf, renderBackOf,
  screenScale, slotSize, stopHub, underTheGpuLease, useApp, type Box, type Hub, type Image, type JsonObject, type Presentation, type Report, type Size,
} from '../../../tests/acceptance/3517/helpers.ts';
import { DOOR, HEIGHT, character, denseCrate, door, threeMaterialCrate, type Fixture } from '../../../tests/acceptance/936-redraft-b/fixtures.ts';
import type { Json } from '../../../tests/acceptance/936-redraft-b/gltf.ts';
import { brief, input, runGame, stored, withWorld, type Recipe } from '../../../tests/acceptance/936-redraft-b/helpers.ts';
import { paintedCrate } from './painted.ts';
import { CELL, CRATE_HEIGHT, SWING_S, cells, type Cell, type MadeSet, type SetName } from './scenes.ts';

const app = useApp();
cleanUpAfterTheFile();

const WORK = join(tmpdir(), 'deep-936-evidence');
const COLUMNS = 3;
const SEEK_AT_MS = 1_000;
const RUN_MS = 10_500;
const FPS = 12;
const docOf = (n: number): string => `01JB0936E${String(n).padStart(17, '0')}`;
const rectOf = (i: number): Box => [(i % COLUMNS) * CELL[0], Math.floor(i / COLUMNS) * CELL[1], CELL[0], CELL[1]];

const CRATE: Recipe = { class: 'prop', prompt: 'a wooden shipping crate with plank sides', height: CRATE_HEIGHT, budget: 'small_prop' };
const COURIER: Recipe = { class: 'character', prompt: 'a sturdy courier in work clothes, T-pose', height: HEIGHT, budget: 'character', forward: '-x' };
const HUNG: Recipe = { class: 'prop', prompt: 'a plain painted interior door', height: DOOR.height, budget: 'small_prop', pivot: 'hinge' };
const CASES: Record<SetName, { recipe: Recipe; made: () => Fixture }> = {
  crate: { recipe: CRATE, made: denseCrate },
  painted: { recipe: CRATE, made: paintedCrate },
  baked: { recipe: { ...CRATE, bake: 'atlas' }, made: threeMaterialCrate },
  courier: { recipe: COURIER, made: () => character(HEIGHT / 7.5, -90) },
  hinged: { recipe: HUNG, made: () => door('hinge') },
  centred: { recipe: { ...HUNG, pivot: 'floor' }, made: () => door('centre') },
};

interface GameSet extends MadeSet { receipt: Json; chain: string[] }
async function madeSets(): Promise<Record<SetName, GameSet>> {
  return withWorld(async (w) => {
    const out = {} as Record<SetName, GameSet>;
    for (const [name, { recipe, made }] of Object.entries(CASES) as [SetName, (typeof CASES)[SetName]][]) {
      const f = made();
      const inputs = [input(w, 'mesh', f.mesh), ...(f.rigged ? [input(w, 'rigged', f.rigged)] : []), ...(f.lod0 ? [input(w, 'lod0', f.lod0)] : [])];
      const r = await runGame(w, recipe, inputs);
      if (r.status !== 'done') throw Error(`${name}: ${brief(r)}`);
      const { chain, ...receipt } = r.receipt;
      out[name] = { given: f.mesh, asset: stored(w, r.outputs.asset ?? ''), capsuleRadius: Number(receipt.capsule_radius_m ?? 0), receipt, chain: (chain as Json[]).map((c) => `${c.input}:${c.kind} on ${c.tool}`) };
      writeFileSync(join(WORK, `${name}.glb`), out[name].asset);
    }
    return out;
  });
}

function crop(image: Image, [x, y, w, h]: Box): Image {
  const rgba = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) rgba.set(image.rgba.subarray(((y + row) * image.width + x) * 4, ((y + row) * image.width + x + w) * 4), row * w * 4);
  return { width: w, height: h, rgba };
}

const HALF_SWING_FRAMES = (SWING_S / 2) * FPS;
interface Staged { sets: Record<SetName, GameSet>; size: Size; scale: number; hub: Hub; all: Cell[]; backs: string[]; shown: Presentation[]; replies: { atMs: number; reply: JsonObject }[] }
let staged: Staged | undefined;

async function drawnByTheHub(): Promise<Staged> {
  const sets = await madeSets();
  const scale = 2;
  const size = slotSize(CELL, [0, 0, CELL[0], CELL[1]], scale);
  const all = cells(sets);
  const hub = await hubShowing(all.map((_, i) => ({ doc: docOf(i), panel: `p${i}`, rect: rectOf(i) })), Object.values(sets).flatMap((s) => [s.given, s.asset]));
  const backs: string[] = [];
  const swings: string[] = [];
  for (const [i, c] of all.entries()) {
    const file = join(WORK, `${c.key}.json`);
    writeFileSync(file, `${JSON.stringify(c.document, null, 1)}\n`);
    const back = renderBackOf(hub, await deepShow(hub, docOf(i), file, { size }), size, c.key);
    backs[i] = join(WORK, `render-back-${c.key}.png`);
    writeFileSync(backs[i], back.bytes);
    for (let k = 0; c.moving && k <= HALF_SWING_FRAMES; k++) {
      const at = `${(k / FPS).toFixed(3)}s`;
      swings[k] = join(WORK, `render-back-${c.key}-${String(k).padStart(3, '0')}.png`);
      writeFileSync(swings[k]!, renderBackOf(hub, await deepShow(hub, docOf(i), file, { size, t: at }), size, `${c.key} at ${at}`).bytes);
    }
  }
  const shown = await Promise.all(all.map((_, i) => presentationOf(hub, docOf(i))));
  const doors = `p${all.length - 1}`;
  const replies = [
    { atMs: SEEK_AT_MS, reply: await playheadAt(hub, doors, 0) },
    { atMs: SEEK_AT_MS, reply: await control(hub, doors, { type: 'control', control: 'playhead', value: null }) },
  ];
  await stopHub(hub);
  writeFileSync(join(WORK, 'record.json'), `${JSON.stringify({
    size, fps: FPS, swingS: SWING_S, swings,
    cells: all.map((c, i) => ({ key: c.key, title: c.document['title'], moving: c.moving, renderBack: backs[i], renderBackHash: picture(backs[i]!, c.key).pixelHash })),
    sets: Object.fromEntries(Object.entries(sets).map(([n, s]) => [n, { receipt: s.receipt, chain: s.chain }])),
  }, null, 1)}\n`);
  return { sets, size, scale, hub, all, backs, shown, replies };
}

async function drawnInTheWindow(ctx: TestContext, s: Staged): Promise<void> {
  expect(await screenScale(ctx, app()), 'the window draws at the scale the panels were staged for').toBe(s.scale);
  const report: Report = await appShowing(ctx, app(), {
    hub: s.hub, window: [CELL[0] * COLUMNS, CELL[1] * Math.ceil(s.all.length / COLUMNS)], runMs: RUN_MS, revisions: s.shown, replies: s.replies,
    captureMs: Array.from({ length: Math.floor(((RUN_MS - 1_300) * FPS) / 1000) }, (_, k) => 900 + (k * 1000) / FPS),
  });
  mkdirSync(join(WORK, 'window'), { recursive: true });
  const frames = capturedFrames(report).map((f, k) => {
    const file = join(WORK, 'window', `${String(k).padStart(4, '0')}.png`);
    copyFileSync(f.capture!, file);
    return { atMs: f.atMs, file };
  });
  const last = picture(frames.at(-1)!.file, 'the window').image;
  const panels = s.all.map((c, i) => {
    const cell = rectOf(i).map((n) => Math.round(n * s.scale)) as Box;
    return { key: c.key, cell, windowHash: pixelHash(crop(last, cell)) };
  });
  writeFileSync(join(WORK, 'window.json'), `${JSON.stringify({ seekAtMs: SEEK_AT_MS, panels, frames }, null, 1)}\n`);
}

it('makes the #936 sets on a real hub and draws each with the hub\'s renderer, the doors through their swing', async () => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  staged = await drawnByTheHub();
}, 3_600_000);

it('records the app drawing the same sets in its window', async (ctx) => {
  if (!staged) return ctx.skip('BLOCKED: the sets were not made and drawn');
  const s = staged;
  await underTheGpuLease(ctx, () => drawnInTheWindow(ctx, s));
}, 3_600_000);
