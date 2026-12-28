import { describe, expect, it } from 'vitest';
import {
  DARK_SKY, box, livePayload, liveCall, liveSession, liveViews, operatorRow, ortho, passItem, readPng, requireGpu, runOne, sceneDoc,
  sessionIssues, shown, srgbCode, unlit, useBin, useOut, writeJson, writePngAsset, type JsonObject, type Size,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SIZE: Size = [64, 64];
const FRAME_GREY = 0.5;
const TOLERANCE = 1 / 255 + 1 / 1024;
const INPUT = 'picture';
const SESSION = 's-picture';
const AC1 = '#4681.48ee7e5e';
const AC2 = '#4681.3297309f';
const AC4 = '#4681.d6ca6625';

const texel = (x: number, y: number): [number, number, number] => [x * 4, y * 4, x < 32 === y < 32 ? 230 : 20];

function gradientRgba(): Uint8Array {
  const rgba = new Uint8Array(SIZE[0] * SIZE[1] * 4);
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) rgba.set([...texel(x, y), 255], (y * SIZE[0] + x) * 4);
  return rgba;
}

function picturePayload(sha: string): JsonObject {
  return livePayload(sceneDoc('picture-4681', SIZE, {
    cam: ortho(SIZE[0], 10), sky: DARK_SKY, grey: unlit([FRAME_GREY, FRAME_GREY, FRAME_GREY]),
    wall: box([20, 20, 0.2], [0, 0, 0], { material: 'grey' }),
    show: passItem('show', { [INPUT]: { type: 'texture', from: { texture: sha } } }, {
      px: { op: 'pixel@1', args: {} },
      out: { op: 'load@1', args: { tex: INPUT, ixy: 'px' } },
    }, 'out'),
  }));
}

const namesInput = (v: JsonObject): boolean => new RegExp(`\\b${INPUT}\\b`).test(JSON.stringify(v));
const missingNamingInput = (issues: JsonObject[]): JsonObject[] => issues.filter((i) => i['code'] === 'asset_missing' && namesInput(i));

function runMissing(withCanonical: boolean): { dir: string; reply: JsonObject } {
  const dir = out();
  const asset = writePngAsset(dir, SIZE[0], SIZE[1], gradientRgba());
  const doc = writeJson(dir, 'picture.json', picturePayload(asset.sha));
  const call = liveCall(SESSION, doc, SIZE, 2, {});
  if (withCanonical) call['events'] = [{ frame: 2, canonical: { session: SESSION, purpose: 'render_back', frame: 2, size: SIZE } }];
  return { dir, reply: runOne(bin(), dir, call) };
}

describe('a pass operator’s texture input by hash in a live session', () => {
  it(`${AC1} in live, a pass’s image input by hash is the image from the call’s assets: the presented frame is the PNG’s pixels ÷ 255, not the frame’s grey`, () => {
    requireGpu();
    const dir = out();
    const asset = writePngAsset(dir, SIZE[0], SIZE[1], gradientRgba());
    const doc = writeJson(dir, 'picture.json', picturePayload(asset.sha));
    const reply = runOne(bin(), dir, liveCall(SESSION, doc, SIZE, 1, { [asset.sha]: asset.path }));
    const row = liveSession(reply, SESSION);
    expect(row['state'], `the session is live: ${shown(row)}`).toBe('live');
    const view = liveViews(reply, SESSION).find((v) => v['drawn'] === true);
    expect(view, `a frame of ${SESSION} was drawn: ${shown(reply['frames'])}`).toBeDefined();
    expect(operatorRow(view!, 'show')?.['drew'], `the operator show drew itself: ${shown(view!['operators'])}`).toBe('operator');
    const img = readPng(dir, view!['final'], `${SESSION}'s presented frame`);
    expect([img.width, img.height], 'the presented frame is the view’s size').toEqual(SIZE);
    const greyCode = srgbCode(FRAME_GREY);
    const wrong: string[] = [];
    let frameLike = 0;
    for (let y = 0; y < SIZE[1]; y++) {
      for (let x = 0; x < SIZE[0]; x++) {
        const got = img.at(x, y);
        const want = texel(x, y).map((c) => c / 255);
        if (got.slice(0, 3).every((c) => Math.abs(c - greyCode) <= 1)) frameLike++;
        const off = want.some((w, k) => got[k]! < srgbCode(w - TOLERANCE) - 1 || got[k]! > srgbCode(w + TOLERANCE) + 1);
        if (off) wrong.push(`(${x}, ${y}) shows ${got.slice(0, 3).join(', ')}, the image ÷ 255 encodes to ${want.map(srgbCode).join(', ')}`);
      }
    }
    expect(`${wrong.length} of ${SIZE[0] * SIZE[1]} pixels differ from the image, ${frameLike} show the frame's grey ${FRAME_GREY}; first: ${wrong.slice(0, 4).join('; ')}`)
      .toBe(`0 of ${SIZE[0] * SIZE[1]} pixels differ from the image, 0 show the frame's grey ${FRAME_GREY}; first: `);
  }, 3_600_000);

  it(`${AC2} in live, an image the call’s assets don’t hold is never drawn as something else: the session raises asset_missing naming the input, and show draws its fallback`, () => {
    requireGpu();
    const { reply } = runMissing(false);
    const row = liveSession(reply, SESSION);
    expect(missingNamingInput(sessionIssues(row)).length, `the session raises asset_missing naming "${INPUT}": ${shown(row)}`).toBeGreaterThan(0);
    const rows = liveViews(reply, SESSION).filter((v) => v['drawn'] === true).map((v) => operatorRow(v, 'show') ?? null);
    expect(rows.length, `a frame of ${SESSION} was drawn: ${shown(reply['frames'])}`).toBeGreaterThan(0);
    expect(rows.map((r) => r?.['drew'] ?? null), `every drawn frame reports show drew its fallback, never the frame’s color as the image: ${shown(rows)}`)
      .toEqual(rows.map(() => 'fallback'));
  }, 3_600_000);

  it(`${AC4} on the render-back path too, an operator whose image isn’t held never draws the frame’s color as the image: the canonical render draws show’s fallback or refuses with asset_missing, and the session reports asset_missing`, () => {
    requireGpu();
    const { reply } = runMissing(true);
    const canonical = ((reply['canonicals'] ?? []) as JsonObject[]).find((c) => c['session'] === SESSION && c['purpose'] === 'render_back');
    expect(canonical, `a render-back of ${SESSION} is in the reply: ${shown(reply['canonicals'])}`).toBeDefined();
    if (canonical!['code'] !== undefined) {
      expect(canonical!['code'] === 'asset_missing' && namesInput(canonical!), `a refused render-back is refused with asset_missing naming "${INPUT}": ${shown(canonical)}`).toBe(true);
    } else {
      const passes = ((canonical!['operators'] ?? []) as JsonObject[]).map((o) => String(o['operator']));
      expect(passes.filter((p) => p === 'op.show' || p === 'show'), `the render-back drew show’s fallback, not a pass that reads the frame’s color as the image: ${shown(passes)}`).toEqual([]);
    }
    const row = liveSession(reply, SESSION);
    expect(missingNamingInput(sessionIssues(row)).length, `the session reports asset_missing naming "${INPUT}": ${shown(row)}`).toBeGreaterThan(0);
  }, 3_600_000);
});
