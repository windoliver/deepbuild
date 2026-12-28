import { describe, expect, it } from 'vitest';
import {
  isObject, objs, readTexture, requireGpu, runOne, shown, useBin, useOut, writeF32Rgba, writePngAsset, type JsonObject, type JsonValue, type Size,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SIZE: Size = [64, 64];
const FRAME_GREY = 0.5;
const TOLERANCE = 1 / 255 + 1 / 1024;
const INPUT = 'picture';
const AC3 = '#4681.5a57ba55';

const texel = (x: number, y: number): [number, number, number] => [x * 4, y * 4, x < 32 === y < 32 ? 230 : 20];

function gradientRgba(): Uint8Array {
  const rgba = new Uint8Array(SIZE[0] * SIZE[1] * 4);
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) rgba.set([...texel(x, y), 255], (y * SIZE[0] + x) * 4);
  return rgba;
}

const showOperator = (sha: string): JsonObject => ({
  id: 'show', kind: 'pass', origin: 'composed', about: 'The #4681 fixture show.',
  inputs: { [INPUT]: { type: 'texture', from: { texture: sha } } },
  steps: { px: { op: 'pixel@1', args: {} }, out: { op: 'load@1', args: { tex: INPUT, ixy: 'px' } } },
  outputs: { color: 'out', blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 100_000 }, fallback: 'look',
});

function frameCall(dir: string, sha: string, assets: Record<string, string>): JsonObject {
  const color = writeF32Rgba(dir, 'grey', SIZE[0], SIZE[1], [FRAME_GREY, FRAME_GREY, FRAME_GREY, 1]);
  return { call: 'check_operator', operators: [showOperator(sha)], data: { color }, size: SIZE, read: ['show.color'], assets };
}

function missingNamingInput(reply: JsonObject): boolean {
  const named = (v: JsonValue): boolean => new RegExp(`\\b${INPUT}\\b`).test(JSON.stringify(v));
  if (reply['code'] === 'asset_missing' && named(reply)) return true;
  return objs(reply['issues'] ?? [], 'check_operator: issues').some((i) => i['code'] === 'asset_missing' && named(i));
}

describe('a pass operator’s texture input by hash in a check_operator frame', () => {
  it(`${AC3} a frame’s pass reads its image input from the call’s assets: show.color equals the PNG’s pixels ÷ 255, not the frame’s grey`, () => {
    requireGpu();
    const dir = out();
    const asset = writePngAsset(dir, SIZE[0], SIZE[1], gradientRgba());
    const reply = runOne(bin(), dir, frameCall(dir, asset.sha, { [asset.sha]: asset.path }));
    expect(reply['outcome'], `the frame passes the check and runs: ${shown(reply)}`).toBe('accepted');
    const dispatches = objs(reply['dispatches'], 'check_operator: dispatches');
    expect(dispatches.length, 'one dispatch').toBe(1);
    const read = isObject(dispatches[0]!['read']) ? dispatches[0]!['read'] : {};
    const img = readTexture(dir, read['show.color'], 'show.color');
    expect([img.width, img.height], 'the pass’s output is the frame’s size').toEqual(SIZE);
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

  it(`${AC3} a frame whose image the call’s assets don’t hold is refused with asset_missing naming the input, and runs no dispatch`, () => {
    requireGpu();
    const dir = out();
    const asset = writePngAsset(dir, SIZE[0], SIZE[1], gradientRgba());
    const reply = runOne(bin(), dir, frameCall(dir, asset.sha, {}));
    expect(reply['dispatches'], `no frame runs for a missing image: ${shown(reply)}`).toBeUndefined();
    expect(missingNamingInput(reply), `refused with asset_missing naming "${INPUT}": ${shown(reply)}`).toBe(true);
  }, 3_600_000);
});
