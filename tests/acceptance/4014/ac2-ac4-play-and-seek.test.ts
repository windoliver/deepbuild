import { expect, it } from 'vitest';
import { FPS, REACHED, SOUGHT_FROM, cornerDoc, type LampMove } from './corner.ts';
import { AC, TIMEOUT, failsNaming, framesLitByRays, gatherMs, lastAt, look, none, pixelHash, runWithRays, settledWithout, useDir, useGpu, writeJson, type JsonObject, type Planted, type Size } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [480, 300];
const EXPORT_SAMPLES = 4;
const RESTING_FRAMES = 10;
const RESTING = Array.from({ length: RESTING_FRAMES }, (_, i) => REACHED + i);
const PLAYED: JsonObject = { from: 0, frames: REACHED + RESTING_FRAMES };
const SOUGHT: JsonObject = { from: SOUGHT_FROM, frames: 1 + RESTING_FRAMES, seeks: [{ after: SOUGHT_FROM, to: REACHED }] };

function viewed(out: string, renderClass: 'render_back' | 'live', move: LampMove, reached: JsonObject): JsonObject {
  return {
    call: 'view3d', class: renderClass, doc: writeJson(out, move, cornerDoc(SIZE, move, 'screen_probes')), look: look({ live: 1, export: EXPORT_SAMPLES, history: true }),
    size: SIZE, fps: FPS, capture: renderClass === 'live' ? RESTING : [REACHED], targets: ['final'], receipt: true, timings: true, ...reached,
  };
}

function canonicalAt(reply: JsonObject, what: string): string {
  const frame = lastAt(framesLitByRays(reply, what), REACHED, what);
  gatherMs(frame, `${what}, frame ${REACHED}`);
  return pixelHash(frame, what);
}
function settledAt(reply: JsonObject, what: string): string {
  const frames = framesLitByRays(reply, what).filter((f) => Number(f['frame']) < REACHED + RESTING_FRAMES);
  gatherMs(frames[0]!, `${what}, the first frame it draws`);
  const settled = frames.filter((f) => Number(f['frame']) >= REACHED && settledWithout(f, EXPORT_SAMPLES, `${what}, frame ${String(f['frame'])}`));
  expect(settled.length, `${what} settles on ${EXPORT_SAMPLES} samples without history while the lamp pauses`).toBeGreaterThan(0);
  return pixelHash(settled[0]!, what);
}

function differencesAt2_5s(planted?: Planted): string[] {
  const out = dir();
  const [played, sought, livePlayed, liveSought] = runWithRays(gpu(), out, [
    viewed(out, 'render_back', 'passing', PLAYED), viewed(out, 'render_back', 'passing', SOUGHT),
    viewed(out, 'live', 'pausing', PLAYED), viewed(out, 'live', 'pausing', SOUGHT),
  ], planted);
  const differ = (name: string, a: string, b: string): string[] => (a === b ? [] : [`${name}: at 2.5 s it hashes ${a} played from 0 and ${b} sought from 5 s`]);
  return [
    ...differ('canonical frame', canonicalAt(played!, 'the canonical frame played from 0'), canonicalAt(sought!, 'the canonical frame sought from 5 s')),
    ...differ('settled live frame', settledAt(livePlayed!, 'the live view played from 0'), settledAt(liveSought!, 'the live view sought from 5 s')),
  ];
}

it(`${AC[2]} at 2.5 s, as a lamp passes, the canonical frame has one pixel hash played from 0 and sought from 5 s, and so does the frame a live view settles on`, () => {
  none(differencesAt2_5s(), 'the corner at 2.5 s');
}, TIMEOUT);

it(`${AC[4]} the planted gatherer that reads the previous frame's probe radiance in a canonical render gives the played and the sought frame at 2.5 s different hashes`, () => {
  failsNaming(differencesAt2_5s('render_back_reads_previous_probe_radiance'), 'canonical frame', 'render_back_reads_previous_probe_radiance');
}, TIMEOUT);
