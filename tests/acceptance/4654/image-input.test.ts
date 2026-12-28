import { describe, expect, it } from 'vitest';
import {
  DARK_SKY, box, frameRead, ortho, passItem, readTexture, requireGpu, runOne, sceneDoc, shown, unlit, useBin, useOut, view3dCall,
  writeJson, writePngAsset, type JsonObject, type Size,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SIZE: Size = [64, 64];
const FRAME_GREY = 0.5;
const TOLERANCE = 1 / 255 + 1 / 1024;
const INPUT = 'picture';

const texel = (x: number, y: number): [number, number, number] => [x * 4, y * 4, x < 32 === y < 32 ? 230 : 20];

function gradientRgba(): Uint8Array {
  const rgba = new Uint8Array(SIZE[0] * SIZE[1] * 4);
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) rgba.set([...texel(x, y), 255], (y * SIZE[0] + x) * 4);
  return rgba;
}

function pictureDoc(sha: string): JsonObject {
  return sceneDoc('picture-4654', SIZE, {
    cam: ortho(SIZE[0], 10), sky: DARK_SKY, grey: unlit([FRAME_GREY, FRAME_GREY, FRAME_GREY]),
    wall: box([20, 20, 0.2], [0, 0, 0], { material: 'grey' }),
    show: passItem('show', { [INPUT]: { type: 'texture', from: { texture: sha } } }, {
      px: { op: 'pixel@1', args: {} },
      out: { op: 'load@1', args: { tex: INPUT, ixy: 'px' } },
    }, 'out'),
  });
}

function refusalNamesInput(reply: JsonObject): boolean {
  return typeof reply['code'] === 'string' && reply['code'] !== '' && new RegExp(`\\b${INPUT}\\b`).test(JSON.stringify(reply));
}

describe('a pass operator’s texture input by hash in view3d', () => {
  it('a pass’s image input is the image, not the frame: its output equals the PNG’s pixels ÷ 255, or view3d refuses the input by name', () => {
    requireGpu();
    const dir = out();
    const asset = writePngAsset(dir, SIZE[0], SIZE[1], gradientRgba());
    const doc = writeJson(dir, 'picture.json', pictureDoc(asset.sha));
    const reply = runOne(bin(), dir, view3dCall(doc, SIZE, { read: ['show.color'], assets: { [asset.sha]: asset.path } }));
    if (reply['code'] !== undefined) {
      expect(refusalNamesInput(reply), `view3d refused the call; a refusal must have a code and name the input "${INPUT}": ${shown(reply)}`).toBe(true);
      return;
    }
    const img = readTexture(dir, frameRead(reply, 0, 'view3d')['show.color'], 'show.color');
    expect([img.width, img.height], 'the pass’s output is the view’s size').toEqual(SIZE);
    const wrong: string[] = [];
    let frameLike = 0;
    for (let y = 0; y < SIZE[1]; y++) {
      for (let x = 0; x < SIZE[0]; x++) {
        const got = img.at(x, y);
        const want = [...texel(x, y).map((c) => c / 255), 1];
        if (got.slice(0, 3).every((c) => Math.abs(c - FRAME_GREY) <= 0.02)) frameLike++;
        if (want.some((w, k) => !(Math.abs(got[k]! - w) <= TOLERANCE))) wrong.push(`(${x}, ${y}) reads ${got.map((c) => c.toFixed(4)).join(', ')}, the image is ${want.map((c) => c.toFixed(4)).join(', ')}`);
      }
    }
    expect(`${wrong.length} of ${SIZE[0] * SIZE[1]} pixels differ from the image, ${frameLike} read the frame's grey ${FRAME_GREY}; first: ${wrong.slice(0, 4).join('; ')}`)
      .toBe(`0 of ${SIZE[0] * SIZE[1]} pixels differ from the image, 0 read the frame's grey ${FRAME_GREY}; first: `);
  }, 3_600_000);

  it('an image the call’s assets don’t hold is never drawn as something else: view3d refuses it with a code naming the input', () => {
    requireGpu();
    const dir = out();
    const asset = writePngAsset(dir, SIZE[0], SIZE[1], gradientRgba());
    const doc = writeJson(dir, 'picture.json', pictureDoc(asset.sha));
    const reply = runOne(bin(), dir, view3dCall(doc, SIZE, { read: ['show.color'], assets: {} }));
    expect(reply['frames'], `view3d drew no frames for a missing image: ${shown(reply)}`).toBeUndefined();
    expect(refusalNamesInput(reply), `view3d refuses with a code naming the input "${INPUT}": ${shown(reply)}`).toBe(true);
  }, 3_600_000);
});
