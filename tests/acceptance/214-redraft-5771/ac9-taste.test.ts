import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BANNER } from '../214-redraft-5674/banner.ts';
import { pixelsOf, recordingOf } from '../214-redraft-5674/png.ts';
import { BORE, CARVED_AT, CARVE_FROM, CELL_M, CHUNK_CELLS, STEPS_A_SLICE } from '../214-redraft-5674/terrain.ts';
import { assembled, baked, builtBins, drawn, seenOf, sha256, SLOW, type Assembled, type JsonObject } from '../214-redraft-5773/helpers.ts';
import { bannerScene, INTO_THE_TUNNEL, pictureCall, terrainScene, torusScene } from '../214-redraft-5773/scenes.ts';
import { GRAY_SCOTT } from './reaction.ts';
import { TERRAIN } from './terrain.ts';

const CRITERION = '#214.1078bb7e';
const STILL: [number, number] = [1280, 720];
const RECORDED: [number, number] = [960, 540];
const RECORDED_FPS = 60 / STEPS_A_SLICE;
const FIRST_CARVED_FRAME = CARVE_FROM / STEPS_A_SLICE;
const RECORDED_FROM = FIRST_CARVED_FRAME - 5;
const RECORDED_FRAMES = BORE.slices + 10;
const SHOWN_AT = { digger: CARVED_AT + 12, cloth: 240, reaction: 900 } as const;
const LAST_STEP = { ...SHOWN_AT, digger: (RECORDED_FROM + RECORDED_FRAMES - 1) * STEPS_A_SLICE };
const FACE_Z = CHUNK_CELLS * CELL_M;
const MOUTH = [(BORE.x - CHUNK_CELLS) * CELL_M, BORE.y * CELL_M, FACE_Z];
const HUE_MARGIN = 48;

const dir = mkdtempSync(join(tmpdir(), 'deep-214-redraft-5771-ac9-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let bins: string;
let programs: Assembled[];
beforeAll(() => {
  bins = builtBins();
  programs = [TERRAIN, BANNER, GRAY_SCOTT].map((p) => assembled(dir, p));
}, SLOW);

const pngOf = (frame: JsonObject): Buffer => readFileSync(join(dir, `${String(frame['final'])}.png`));
const docOf = (name: string, doc: JsonObject): string => {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
};

function inFrame(what: string, frame: JsonObject, item: string, share: number): number[] {
  const seen = seenOf(dir, frame, item);
  expect(seen.share, `${CRITERION}: ${what} covers at least ${share} of its frame`).toBeGreaterThanOrEqual(share);
  expect(seen.edges, `${CRITERION}: ${what} is cut off at no edge of its frame`).toBe(0);
  console.log(`${CRITERION}: ${what} covers ${seen.share.toFixed(3)} of its frame`);
  return seen.pixels;
}

function taste(shown: Record<string, string>): void {
  const path = join(import.meta.dirname, 'TASTE.json');
  const listed = Object.entries(shown).map(([name, hash]) => `  ${name}  ${hash}`).join('\n');
  if (!existsSync(path)) throw Error(`INCONCLUSIVE: ${CRITERION} has no taste call in TASTE.json on these pictures:\n${listed}`);
  const call = JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
  const sorted = (hashes: unknown): string => JSON.stringify(Object.entries(hashes ?? {}).sort());
  const onThese = call['issue'] === 214 && call['criterion'] === CRITERION && typeof call['who'] === 'string' && !Number.isNaN(Date.parse(String(call['when'])));
  if (!onThese || sorted(call['screenshots']) !== sorted(shown)) throw Error(`INCONCLUSIVE: ${CRITERION}'s taste call was made on other pictures than this run drew:\n${listed}`);
  expect(call['verdict'], `${CRITERION}: ${String(call['who'])}'s taste call on these pictures`).toBe('looks_right');
}

describe('the dug terrain, the cloth banner and the Gray-Scott surface drawn from logic, and the one taste call on them', () => {
  it(`${CRITERION} the check run draws the tunnel in chunk 2, the 20 × 14 banner, the Gray-Scott torus and the terrain being carved from the renderer's own frames, and the recorded taste call on exactly those pictures says they look right`, () => {
    const [digger, cloth, reaction] = programs as [Assembled, Assembled, Assembled];
    for (const p of programs) {
      const steps = LAST_STEP[p.id as keyof typeof LAST_STEP] + 1;
      const { traps, fuel } = baked(bins, p, steps);
      expect(traps, `${CRITERION}: ${p.id} traps at no step up to ${steps - 1}`).toEqual([]);
      expect(fuel.length, `${CRITERION}: ${p.id} runs every step up to ${steps - 1}`).toBe(steps);
      console.log(`${CRITERION}: ${p.id} takes at most ${Math.max(...fuel)} of its ${p.budget.fuel} fuel a step over ${steps} steps`);
    }

    const terrainDoc = docOf('terrain', terrainScene(digger));
    const [[aimed]] = drawn(bins, dir, [pictureCall(terrainDoc, digger, STILL, { fps: 60, from: SHOWN_AT.digger, frames: 1, capture: 'none', project: [MOUTH] })]) as [[JsonObject]];
    const mouth = (aimed['projected'] as [number, number][])[0]!.map(Math.round);
    const [[terrain], [banner], [torus], recording] = drawn(bins, dir, [
      pictureCall(terrainDoc, digger, STILL, { fps: 60, from: SHOWN_AT.digger, frames: 1, clicks: [{ frame: SHOWN_AT.digger, at: mouth }] }),
      pictureCall(docOf('banner', bannerScene(cloth)), cloth, STILL, { fps: 60, from: SHOWN_AT.cloth, frames: 1 }),
      pictureCall(docOf('torus', torusScene(reaction)), reaction, STILL, { fps: 60, from: SHOWN_AT.reaction, frames: 1 }),
      pictureCall(docOf('carving', terrainScene(digger, INTO_THE_TUNNEL)), digger, RECORDED, { fps: RECORDED_FPS, from: RECORDED_FROM, frames: RECORDED_FRAMES }),
    ]) as [[JsonObject], [JsonObject], [JsonObject], JsonObject[]];

    const carved = Array.from({ length: BORE.slices }, (_, n) => FIRST_CARVED_FRAME + n);
    const changed = recording.slice(1).filter((f, n) => f['final'] !== recording[n]!['final']).map((f) => f['frame']);
    expect(changed, `${CRITERION}: the recording's picture changes in each frame the tunnel grows (${carved[0]} to ${carved.at(-1)}) and in no other`).toEqual(carved);

    const { pick, hit } = (terrain['clicks'] as { pick: string; hit: { point: number[] }[] }[])[0]!;
    expect(pick, `${CRITERION}: the still draws chunk 2 at the tunnel's mouth, pixel ${mouth.join(', ')}`).toBe('terrain#2');
    expect(hit[0]!.point[2], `${CRITERION}: at the mouth the terrain lies inside the tunnel, more than 1 m behind chunk 2's face at z = ${FACE_Z}`).toBeLessThan(FACE_Z - 1);

    inFrame('the dug terrain', terrain, 'terrain', 0.25);
    inFrame('the carving terrain', recording[0]!, 'terrain', 0.25);
    inFrame('the banner', banner, 'banner', 0.1);
    const surface = inFrame('the Gray-Scott torus', torus, 'torus', 0.2);
    const { rgba } = pixelsOf(pngOf(torus));
    const redOverBlue = surface.map((n) => rgba[n * 4]! - rgba[n * 4 + 2]!);
    const warm = redOverBlue.filter((d) => d >= HUE_MARGIN).length / surface.length;
    const bare = redOverBlue.filter((d) => d <= -HUE_MARGIN).length / surface.length;
    console.log(`${CRITERION}: at step ${SHOWN_AT.reaction} the pattern's warm colors cover ${warm.toFixed(3)} of the torus's pixels and the bare blue ${bare.toFixed(3)}`);
    expect(warm, `${CRITERION}: the Gray-Scott pattern's warm colors cover part of the torus's pixels`).toBeGreaterThan(0.15);
    expect(bare, `${CRITERION}: the bare surface's blue shows between the pattern's parts`).toBeGreaterThan(0.15);

    const shown = {
      'terrain-tunnel.png': pngOf(terrain),
      'cloth-banner.png': pngOf(banner),
      'gray-scott-torus.png': pngOf(torus),
      'terrain-carving.apng': recordingOf(recording.map(pngOf), RECORDED_FPS),
    };
    const kept = resolve(process.env['DEEP_TASTE_OUT'] ?? join(dir, 'taste'));
    mkdirSync(kept, { recursive: true });
    for (const [name, bytes] of Object.entries(shown)) writeFileSync(join(kept, name), bytes);
    const hashes = Object.fromEntries(Object.entries(shown).map(([name, bytes]) => [name, sha256(bytes)]));
    console.log(`${CRITERION}: drawn from the renderer's own frames:\n${Object.entries(hashes).map(([name, hash]) => `  ${name}  ${hash}`).join('\n')}`);
    taste(hashes);
  }, SLOW);
});
