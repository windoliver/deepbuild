import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assembled, baked, builtBins, drawn, HERE, seenOf, sha256, SLOW, type Assembled, type Frame, type JsonObject, type Seen } from './helpers.ts';
import { pixelsOf, recordingOf } from './png.ts';
import { PROGRAMS } from './programs.ts';
import { bannerScene, INTO_THE_TUNNEL, pictureCall, terrainScene, torusScene } from './scenes.ts';
import { BORE, CARVED_AT, CARVE_FROM, CELL_M, CHUNK_CELLS, STEPS_A_SLICE } from './terrain.ts';

const CRITERION = '#214.1078bb7e';
const STILL: [number, number] = [1280, 720];
const RECORDED: [number, number] = [960, 540];
const RECORDED_FPS = 60 / STEPS_A_SLICE;
const RECORDED_FROM = CARVE_FROM / STEPS_A_SLICE - 10;
const RECORDED_FRAMES = BORE.slices + 20;
const LAST_RECORDED = RECORDED_FROM + RECORDED_FRAMES - 1;
const SHOWN_AT = { digger: CARVED_AT + 2, cloth: 260, reaction: 1500 } as const;
const LAST_STEP = { ...SHOWN_AT, digger: LAST_RECORDED * STEPS_A_SLICE };
const MOUTH = [575, 524];
const FACE_Z = CHUNK_CELLS * CELL_M;

const dir = mkdtempSync(join(tmpdir(), 'deep-214-redraft-5674-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let bins: string;
let programs: Assembled[];
beforeAll(() => {
  bins = builtBins();
  programs = PROGRAMS.map((p) => assembled(dir, p));
}, SLOW);

const fileOf = (frame: Frame): Buffer => readFileSync(join(dir, `${frame.final}.png`));
const docOf = (name: string, doc: JsonObject): string => {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
};

function fillsTheFrame(what: string, seen: Seen, share: number): void {
  expect(seen.share, `${what} fills at least ${share} of the frame`).toBeGreaterThanOrEqual(share);
  for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(seen[side], `${what} isn't cut off at the ${side}`).toBeGreaterThan(0);
  expect(Math.abs(seen.left - seen.right), `${what} is centred across the frame`).toBeLessThan(0.1);
  expect(Math.abs(seen.top - seen.bottom), `${what} is centred down the frame`).toBeLessThan(0.1);
}

function taste(shown: Record<string, string>): void {
  const path = join(HERE, 'TASTE.json');
  const listed = Object.entries(shown).map(([name, hash]) => `  ${name}  ${hash}`).join('\n');
  if (!existsSync(path)) throw Error(`INCONCLUSIVE: ${CRITERION} has no taste call (README: The taste call) on these pictures:\n${listed}`);
  const call = JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
  const madeOnThese = call['issue'] === 214 && call['criterion'] === CRITERION && typeof call['who'] === 'string' && !Number.isNaN(Date.parse(String(call['when'])));
  const sorted = (hashes: unknown): string => JSON.stringify(Object.entries(hashes ?? {}).sort());
  if (!madeOnThese || sorted(call['screenshots']) !== sorted(shown)) throw Error(`INCONCLUSIVE: ${CRITERION}'s taste call was made on other pictures than this run drew:\n${listed}`);
  expect(call['verdict'], `${CRITERION}: ${String(call['who'])}'s taste call on these pictures`).toBe('looks_right');
}

describe('the dug terrain, the cloth banner and the Gray-Scott surface, drawn from logic, and the one taste call on them', () => {
  it(`${CRITERION} the check run draws the tunnel in chunk 2, the 20 × 14 banner, the grown pattern and the terrain being carved from the renderer's own frames, and the recorded taste call on exactly those pictures says they look right`, () => {
    const [digger, cloth, reaction] = programs as [Assembled, Assembled, Assembled];
    for (const p of programs) {
      const steps = LAST_STEP[p.id as keyof typeof LAST_STEP] + 1;
      const { traps, fuel } = baked(bins, p, steps);
      expect(traps, `${p.id} traps at no step`).toEqual([]);
      expect(fuel.length, `${p.id} runs every step`).toBe(steps);
      console.log(`${CRITERION}: ${p.id} takes at most ${Math.max(...fuel)} of its ${p.budget.fuel} fuel a step over ${steps} steps`);
    }

    const [[terrain], [banner], [torus], recording] = drawn(bins, dir, [
      pictureCall(docOf('terrain', terrainScene(digger)), digger, STILL, { fps: 60, from: SHOWN_AT.digger, frames: 1, clicks: [{ frame: SHOWN_AT.digger, at: MOUTH }] }),
      pictureCall(docOf('banner', bannerScene(cloth)), cloth, STILL, { fps: 60, from: SHOWN_AT.cloth, frames: 1 }),
      pictureCall(docOf('torus', torusScene(reaction)), reaction, STILL, { fps: 60, from: SHOWN_AT.reaction, frames: 1 }),
      pictureCall(docOf('carving', terrainScene(digger, INTO_THE_TUNNEL)), digger, RECORDED, { fps: RECORDED_FPS, from: RECORDED_FROM, frames: RECORDED_FRAMES }),
    ]) as [[Frame], [Frame], [Frame], Frame[]];

    const changed = recording.slice(1).filter((f, n) => f.final !== recording[n]!.final).map((f) => f.frame);
    const carved = Array.from({ length: BORE.slices }, (_, n) => CARVE_FROM / STEPS_A_SLICE + n);
    expect(changed, `${CRITERION}: the recording's picture changes in each frame the tunnel grows, whole before frame ${carved[0]} and carved from frame ${carved.at(-1)} to ${LAST_RECORDED}`).toEqual(carved);

    const { pick, hit } = terrain.clicks![0]!;
    expect(pick, `${CRITERION}: chunk 2 is drawn at the tunnel's mouth`).toBe('terrain#2');
    expect(hit[0]!.point[2], `${CRITERION}: the tunnel goes into chunk 2 behind its face at z = ${FACE_Z}`).toBeLessThan(FACE_Z - 1);

    fillsTheFrame('the dug terrain', seenOf(dir, terrain, 'terrain'), 0.35);
    fillsTheFrame('the recorded terrain', seenOf(dir, recording[0]!, 'terrain'), 0.35);
    fillsTheFrame('the banner', seenOf(dir, banner, 'banner'), 0.3);
    const surface = seenOf(dir, torus, 'torus');
    fillsTheFrame('the Gray-Scott torus', surface, 0.35);
    const { rgba } = pixelsOf(fileOf(torus));
    const grown = surface.pixels.filter((n) => rgba[n * 4]! > rgba[n * 4 + 2]!).length / surface.pixels.length;
    expect(grown, `${CRITERION}: the pattern's own colors cover part of the torus's pixels`).toBeGreaterThan(0.2);
    expect(grown, `${CRITERION}: the pattern leaves the bare surface between its parts`).toBeLessThan(0.8);

    const shown = {
      'terrain-tunnel.png': fileOf(terrain),
      'cloth-banner.png': fileOf(banner),
      'gray-scott-torus.png': fileOf(torus),
      'terrain-carving.apng': recordingOf(recording.map(fileOf), RECORDED_FPS),
    };
    const kept = resolve(process.env['DEEP_TASTE_OUT'] ?? join(dir, 'taste'));
    mkdirSync(kept, { recursive: true });
    for (const [name, bytes] of Object.entries(shown)) writeFileSync(join(kept, name), bytes);
    const hashes = Object.fromEntries(Object.entries(shown).map(([name, bytes]) => [name, sha256(bytes)]));
    console.log(`${CRITERION}: drawn from the renderer's own frames:\n${Object.entries(hashes).map(([name, hash]) => `  ${name}  ${hash}`).join('\n')}`);
    taste(hashes);
  }, SLOW);
});
