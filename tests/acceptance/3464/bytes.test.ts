import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ITEM, board, render, sessionLine, stored } from '../3467/helpers.ts';
import { frameBytesOf, shownOf, type JsonValue } from '../3467/judges.ts';
import { FLICKS, TIMEOUT, journey, reference, useBinary, useTemp, vp9Decodes } from './helpers.ts';

const renderBin = useBinary('deep-canvas-render');
const showBin = useBinary('deep-show');
const temp = useTemp('3464-bytes');
const OUTPUT: [number, number] = [640, 360];
const FRAME = (OUTPUT[0] * OUTPUT[1] * 3) / 2;
const LIMIT = 8_000_000;

function bytesProblem(answer: JsonValue | undefined, frames: number): string | null {
  const shown = shownOf(answer, ITEM, 'session');
  if (typeof shown === 'string') return shown;
  const order = shown.map((s) => s.frame);
  if (order.length !== frames || order.some((f, k) => f !== k)) return `the session showed frames ${order.slice(0, 12).join(', ')}${order.length > 12 ? ', …' : ''} (${order.length}), not each of the ${frames} frames once in order`;
  const held = frameBytesOf(answer, ITEM, 'session');
  if (typeof held === 'string') return held;
  if (held.worker < FRAME) return `the worker held ${held.worker} bytes of frames, under one ${OUTPUT.join(' × ')} frame (${FRAME}), so it counted no frame`;
  return held.worker < LIMIT ? null : `the worker held ${held.worker} bytes of frames, not under ${LIMIT}`;
}

describe('#3464 the journey WebM decoded at 640 × 360 holds under 8 MB of frames in the worker', () => {
  it('#3464.920dc102 played through at a 640 × 360 output, the worker holds under 8 MB of frame bytes', () => {
    const dir = temp();
    const path = journey();
    vp9Decodes(showBin(), join(dir, 'evidence'), join(dir, 'gate'), path);
    const ref = reference(path);
    const { store, sha } = stored(dir, path);
    const times = ref.pts.map((p) => (p * ref.tb[0] * FLICKS) / ref.tb[1]);
    const doc = board('bytes', sha, OUTPUT, Math.ceil(times.at(-1)! / FLICKS) + 1);
    const [answer] = render(renderBin(), 'session', [sessionLine(doc, store, times)], 'a session playing the journey WebM at 640 × 360');
    console.log(`#3464.920dc102 frame bytes held: ${JSON.stringify(frameBytesOf(answer, ITEM, 'session'))}`);
    expect(bytesProblem(answer, ref.pts.length), 'the worker holds under 8,000,000 bytes of frames').toBeNull();
  }, TIMEOUT);
});
