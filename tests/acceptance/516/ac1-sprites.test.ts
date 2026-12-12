import { beforeAll, describe, expect, it } from 'vitest';
import { CELL, CLIPS, FIRST_WALK_FRAME, FRAMES, PALETTE, SIZE, framePixel, sheetJson, sheetPng } from './fixtures.ts';
import { AC, TIMEOUT, decodePng, done, importRun, jsonOutput, must, openWorld, outputBytes, outputsOf, plantRefusal, show, type Given, type Line, type Outcome, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld('sprites'); }, TIMEOUT);

const SHEET: Given[] = [{ name: 'file', file: 'sheet.json', bytes: sheetJson() }, { name: 'image', file: 'sheet.png', bytes: sheetPng() }];
const importSheet = (world: World, extra: Line = {}): Promise<Outcome> => importRun(world, { from: 'sprites', ...extra }, SHEET);
const frameNames = (o: Outcome): string[] => Object.keys(outputsOf(o)).filter((n) => /^frame\.\d+$/.test(n)).sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)));

function frameDiffers(world: World, o: Outcome, k: number): string {
  const bytes = outputBytes(world, o, `frame.${k}`);
  if (typeof bytes === 'string') return bytes;
  const img = decodePng(bytes);
  if (typeof img === 'string') return `frame.${k} is ${img}`;
  if (img.width !== SIZE || img.height !== SIZE) return `frame.${k} is ${img.width} × ${img.height}, not the sprite's ${SIZE} × ${SIZE}`;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const got = [...img.rgba.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4)];
    const want = framePixel(k, x, y);
    if (want[3] === 0 ? got[3] !== 0 : got.join() !== want.join()) return `frame.${k}'s pixel (${x}, ${y}) is ${got.join(',')} where the file's frame ${k}, trimmed to ${FRAMES[k]!.w} × ${FRAMES[k]!.h} at (${FRAMES[k]!.x}, ${FRAMES[k]!.y}), has ${want.join(',')}`;
  }
  return '';
}

const gridHolds = (await import(new URL('../../../packages/jobs/asset-tools/check/pixel.mjs', import.meta.url).href) as { gridHolds(assets: { name: string; bytes: Buffer; frame?: number }[], palette: string, cell: number): string[] }).gridHolds;

describe(`${AC[1]} A sprite fixture of 3 tags (idle of 4 frames, walk of 6, hit of 2) with trimmed frames imports to 12 images and 3 clips with the file's durations, each frame at its offset; a planted importer that drops trim offsets draws the walk shifted and fails the fixture's per-frame offsets, naming the frame; and with a pixel palette set, every frame passes pixel.grid`, () => {
  it('the trimmed sheet imports to 12 frame images, each the sprite\'s size with its pixels at the file\'s offset, and the clips idle, walk and hit with the file\'s frames and durations', async () => {
    const world = must(w, 'a hub with the import kind\'s sprites tool');
    const o = await importSheet(world);
    expect(done(o), `the sheet imports: ${o.text.slice(0, 900)}`).toBe(true);
    expect(frameNames(o), 'one image a frame, frame.0 to frame.11').toEqual(FRAMES.map((_, k) => `frame.${k}`));
    for (const k of FRAMES.keys()) expect(frameDiffers(world, o, k), `frame ${k} (${FRAMES[k]!.tag}) at its offset`).toBe('');
    const clips = must(jsonOutput(world, o, 'clips'), 'the clips output');
    expect(clips, `the clips with the file's frames and durations: ${show(clips)}`).toEqual(CLIPS);
  }, TIMEOUT);

  it('planted drops_trim_offsets: sprites-as-is qualifies and is listed; the importer that draws each frame at the corner fails the kind\'s qualification naming the walk\'s first frame, and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s sprites tool');
    const text = await plantRefusal(world, 'drops_trim_offsets');
    expect(new RegExp(`frame[ .#]?${FIRST_WALK_FRAME}(?![0-9])`, 'i').test(text), `the refusal names frame.${FIRST_WALK_FRAME}, the walk's first frame: ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);

  it(`with pixel {palette: ${PALETTE}, cell: ${CELL}} the sheet imports and every one of its 12 frames passes pixel.grid`, async () => {
    const world = must(w, 'a hub with the import kind\'s sprites tool');
    const o = await importSheet(world, { pixel: { palette: PALETTE, cell: CELL } });
    expect(done(o), `the sheet imports with a pixel palette set: ${o.text.slice(0, 900)}`).toBe(true);
    const names = frameNames(o);
    expect(names.length, 'twelve frames').toBe(FRAMES.length);
    const frames = names.map((name) => ({ name, bytes: must(outputBytes(world, o, name), name), frame: 1 }));
    expect(gridHolds(frames, PALETTE, CELL), 'pixel.grid on every frame').toEqual([]);
    for (const k of FRAMES.keys()) expect(frameDiffers(world, o, k), `frame ${k} at its offset`).toBe('');
  }, TIMEOUT);
});
