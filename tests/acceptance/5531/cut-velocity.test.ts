import { describe, it } from 'vitest';
import {
  AC, B_AIM, CUT, WAYS, blur, cutDoc, failsNaming, finalOf, frameAt, heldDoc, look, none, outgoingPanelProblems, reads, requireMetal, runGpu,
  useDir, useGpu, velocityOf, view3d, viewProblems, worstOnMarker, writeJson, type Planted, type Velocity,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

function stillMarkerProblems(v: Velocity): string[] {
  const worst = worstOnMarker(v, B_AIM, ([x, y]) => Math.max(Math.abs(x), Math.abs(y)));
  return worst.off < 0.01 ? [] : [`${v.what}: the velocity target at the marker's interior reads ${reads(worst)}, not below 0.01 px in each axis`];
}

function firstBFrameProblems(method: 'samples' | 'velocity', planted?: Planted): string[] {
  const out = dir();
  const blurred = look({ motionBlur: blur(method, 8) });
  const cut = writeJson(out, 'cut', cutDoc());
  const ways = Object.entries(WAYS);
  const replies = runGpu(bin(), out, [
    ...ways.map(([, way]) => view3d(cut, blurred, way)),
    view3d(writeJson(out, 'held', heldDoc()), blurred, WAYS.seek),
    view3d(cut, look(), WAYS.seek),
  ], planted);
  const held = finalOf(out, frameAt(replies[ways.length]!, CUT, 'B held'), `frame 24 with B held across the whole shutter (${method})`);
  const unblurred = frameAt(replies[ways.length + 1]!, CUT, 'the cut without motion blur');
  const drawn = ways.map(([name], i) => {
    const f = frameAt(replies[i]!, CUT, `the cut by ${name}`);
    const what = `the first B frame by ${name} (${method})`;
    return { final: finalOf(out, f, what), velocity: velocityOf(out, f, what) };
  });
  console.log(`${AC[2]} ${method}${planted ? ` (${planted})` : ''}: ${drawn.map((d) => `${d.final.what}: final ${d.final.hash.slice(0, 12)}, marker ${reads(worstOnMarker(d.velocity, B_AIM, ([x, y]) => Math.max(Math.abs(x), Math.abs(y))))}`).join('; ')}`);
  const failures = [...viewProblems(held, 'B'), ...stillMarkerProblems(velocityOf(out, unblurred, 'the first B frame without motion blur'))];
  for (const d of drawn) {
    failures.push(...stillMarkerProblems(d.velocity), ...outgoingPanelProblems(d.final));
    if (d.final.hash !== held.hash) failures.push(`${d.final.what} differs from ${held.what}: a streak or the outgoing panel survives`);
  }
  if (new Set(drawn.map((d) => d.final.hash)).size > 1) failures.push(`seek, playback and export draw different first B frames (${method})`);
  if (new Set(drawn.map((d) => d.velocity.hash)).size > 1) failures.push(`seek, playback and export read different velocity targets in the first B frame (${method})`);
  return failures;
}

describe(`${AC[2]} a hard cut keeps the outgoing camera out of velocity blur and the velocity target`, () => {
  it(`${AC[2]} under velocity blur the marker's interior reads below 0.01 px in each axis, no streak or outgoing panel survives, the target without blur agrees, and seek, playback and lossless export agree`, () => {
    requireMetal();
    none(firstBFrameProblems('velocity'), 'the first B frame under velocity blur');
  }, 1_800_000);

  it(`${AC[2]} under eight-sample blur, adaptive skip on, the velocity target still reads below 0.01 px on the marker, and seek, playback and lossless export agree`, () => {
    requireMetal();
    none(firstBFrameProblems('samples'), 'the first B frame under eight-sample blur');
  }, 1_800_000);

  it(`${AC[2]} the outgoing camera planted for the opening velocity endpoint (--planted velocity_open_outgoing_camera) fails, naming the velocity target at the marker`, () => {
    requireMetal();
    failsNaming(firstBFrameProblems('velocity', 'velocity_open_outgoing_camera'), ['the velocity target at the marker\'s interior reads'], '--planted velocity_open_outgoing_camera');
  }, 1_800_000);
});
