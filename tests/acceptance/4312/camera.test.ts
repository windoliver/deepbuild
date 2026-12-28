import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, pngFrames, type Image } from '../501/helpers.ts';
import { CARD, LAMP, TIMEOUT, lampDoc, runCalls, show, stillCall, useRun, type JsonObject } from '../904/helpers.ts';

type Size = [number, number];
type Box = [number, number, number, number];

const run = useRun();

const FRAME: Size = [200, 100];
const VIEW_WIDTH = 100;
const K = FRAME[0] / VIEW_WIDTH;
const CENTER: Size = [FRAME[0] / 2, FRAME[1] / 2];
const TARGET: Size = [100, 50];
const PANNED_X = 115;
const PAN_AT = 1;
const BLOCK: Box = [90, 40, 10, 10];
const PAN_DOC = '01JB4312000000000000000001';

const landsAt = (p: number, target: number, center: number): number => (p - target) * K + center;
function blockSeenFrom(targetX: number): Box {
  const [x, y, w, h] = BLOCK;
  return [landsAt(x, targetX, CENTER[0]), landsAt(y, TARGET[1], CENTER[1]), landsAt(x + w, targetX, CENTER[0]), landsAt(y + h, TARGET[1], CENTER[1])];
}

function panDoc(): JsonObject {
  return {
    format: 1, id: PAN_DOC, profile: 'figure', title: 'The pan', description: 'A block the #4312 acceptance tests watch through a panning camera.', size: FRAME,
    camera: 'cam',
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [...TARGET, 0], view_width: VIEW_WIDTH } },
      block: { id: 'block', kind: 'rect@1', name: 'block', role: 'part', order: 'a0001', params: { box: BLOCK, paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
    },
    transport: { span: '2s', frame_rate: [30, 1] },
    channels: {
      pan: {
        target: 'items/cam/params/target/0', type: 'f32',
        keys: { k0: { t: '0s', value: TARGET[0], interp: 'hold' }, k1: { t: `${PAN_AT}s`, value: PANNED_X, interp: 'hold' } },
      },
    },
  };
}

function pixelAt(img: Image, x: number, y: number): string {
  const i = (y * img.width + x) * 4;
  return Array.from(img.rgba.subarray(i, i + 4)).join(',');
}

function pixelsOtherThan(img: Image, ground: string): { box: Box | null; count: number } {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  let count = 0;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (pixelAt(img, x, y) === ground) continue;
    count++;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { box: count ? [x0, y0, x1 + 1, y1 + 1] : null, count };
}

function pngSeqStillsAt(document: JsonObject, times: string[], size: Size, what: string): Image[] {
  const dir = run.dir();
  const id = String(document['id']);
  const replies = runCalls(run.bin(), run.dir(), [document], times.map((t) => stillCall(id, join(dir, t), { t }, size)), what);
  return replies.map((reply, i) => {
    const at = `${what}: the png_seq still at ${times[i]}`;
    expect(reply['outcome'], `${at} is exported: ${show(reply, 800)}`).toBe('exported');
    const files = pngFrames(join(dir, times[i]!), at);
    expect(files.length, `${at} wrote one PNG`).toBe(1);
    const img = decodePng(files[0]!);
    expect([img.width, img.height], `${at} is ${size.join(' × ')}`).toEqual(size);
    return img;
  });
}

describe('#4312 a png_seq frame of a no-shot 2D document draws its items through its orthographic camera at that time', () => {
  it(`the lamp at ${LAMP.emptyAt} s, its camera target panned to x 20000, exports a frame holding only the ground`, () => {
    const [atZero, panned] = pngSeqStillsAt(lampDoc(), ['0s', `${LAMP.emptyAt}s`], CARD, 'the lamp');
    const ground = pixelAt(atZero!, 10, 10);
    expect(pixelAt(atZero!, 250, 200), `the fixture: at 0 s the block at [100, 100, 400, 300] is drawn over the ground ${ground}`).not.toBe(ground);
    expect(pixelsOtherThan(panned!, ground), `at ${LAMP.emptyAt} s the camera sees no item, so no pixel differs from the ground ${ground}`).toEqual({ box: null, count: 0 });
  }, TIMEOUT);

  it(`a 10 × 10 block seen through a camera of view width ${VIEW_WIDTH} on a ${FRAME[0]}-wide frame lands at (p − target) × ${K} + center, and moves ${(PANNED_X - TARGET[0]) * K} px left when the target pans ${PANNED_X - TARGET[0]} right`, () => {
    const [before, after] = pngSeqStillsAt(panDoc(), ['0s', `${PAN_AT}s`], FRAME, 'the pan');
    const ground = pixelAt(before!, 0, 0);
    const area = (BLOCK[2] * K) * (BLOCK[3] * K);
    expect(pixelsOtherThan(before!, ground), `at 0 s, target x ${TARGET[0]}, the block's pixels fill ${show(blockSeenFrom(TARGET[0]))}`).toEqual({ box: blockSeenFrom(TARGET[0]), count: area });
    expect(pixelsOtherThan(after!, ground), `at ${PAN_AT} s, target x ${PANNED_X}, the block's pixels fill ${show(blockSeenFrom(PANNED_X))}`).toEqual({ box: blockSeenFrom(PANNED_X), count: area });
  }, TIMEOUT);
});
