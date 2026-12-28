import { describe, expect, it } from 'vitest';
import {
  AC, KEY, STILL_SIZE, TIMEOUT, canvasFrame, clipMade, deliversClips, encodeClip, job, moduleExport, motionArgs, none, notDone, openWorld, pngOf,
  show, statusOf, still, storedFrames, type Outcome, type Rgb,
} from './helpers.ts';

const FROM: Rgb = [255, 0, 255];
const TO: Rgb = [202, 80, 177];
const FRAMES = 12;
const NEAR = 60;
const groundOf = (i: number): Rgb => FROM.map((v, c) => Math.round(v + ((TO[c]! - v) * i) / (FRAMES - 1))) as Rgb;
const WHAT = 'the clip whose ground drifts from (255, 0, 255) to (202, 80, 177)';
const PROMPT = 'the wanderer stands while the light on the ground changes';

type Fringe = (frames: Buffer[], params: { key: string }) => { found: string[]; readings?: { share?: number } } | { blocked: string };

async function driftProblems(plant?: string): Promise<{ problems: string[]; r: Outcome }> {
  const clip = encodeClip(Array.from({ length: FRAMES }, (_, i) => canvasFrame({}, groundOf(i))));
  const w = await openWorld(plant ? { plant } : {});
  deliversClips(w, { [PROMPT]: clip });
  const r = await job(w, motionArgs(w, PROMPT, pngOf(still()), STILL_SIZE, { action: 'stands still', loop: false, duration: FRAMES / 24 }));
  if (statusOf(r) !== 'done') return { r, problems: [notDone(r, WHAT)] };
  const problems: string[] = [];
  const { bytes, images } = storedFrames(w, r, WHAT, problems);
  if (images.length !== FRAMES) problems.push(`${WHAT}: the flipbook holds ${images.length} frames, not ${FRAMES}`);
  images.forEach((img, i) => {
    const g = groundOf(i);
    let count = 0;
    let first = '';
    for (let p = 0; p < img.width * img.height; p++) {
      const [red, green, blue, alpha] = img.rgba.subarray(p * 4, p * 4 + 4);
      if (alpha! < 128 || Math.hypot(red! - g[0], green! - g[1], blue! - g[2]) >= NEAR) continue;
      if (!count++) first = `(${p % img.width}, ${Math.floor(p / img.width)}) is (${red}, ${green}, ${blue}) alpha ${alpha}`;
    }
    if (count) problems.push(`${WHAT}: frame.${i} keeps ${count} opaque pixels of its ground (${g.join(', ')}), the first ${first}`);
  });
  const fringe = await moduleExport<Fringe>('packages/jobs/meshgen/check/drawing.mjs', 'fringe');
  const made = clipMade(w, r, 'frame.0');
  const asked = typeof made.key === 'string' ? made.key : KEY;
  const read = fringe(bytes, { key: asked });
  if ('blocked' in read) problems.push(`${WHAT}: #125's fringe reading can't read the frames: ${read.blocked}`);
  else problems.push(...read.found.map((f) => `${WHAT}: #125's fringe reading against ${asked}: ${f}`));
  return { r, problems };
}

describe(`${AC[2]} a ground that drifts from the asked key is keyed on each frame's own border`, () => {
  it(`${AC[2]} a recorded clip whose ground drifts from (255, 0, 255) to (202, 80, 177) over 12 frames keys with no opaque pixel of any frame's ground and passes #125's fringe reading on every frame`, async () => {
    none((await driftProblems()).problems, 'the drifting-ground clip');
  }, TIMEOUT);

  it(`${AC[2]} planted clip-keys-asked keys every frame on the asked #ff00ff, leaves a fringe and fails, naming the frame and the share`, async () => {
    const { r, problems } = await driftProblems('clip-keys-asked');
    const reason = String(r.value.reason ?? r.value.cause ?? '');
    expect(['failed', 'refused'], `the drifting-ground clip keyed on the asked key fails: ${problems.join(' | ').slice(0, 1500)}`).toContain(statusOf(r));
    expect(/\bframe[ .]\d+/.test(reason) && /\d+(\.\d+)?%/.test(reason), `the failure names the frame and the share: ${show(r.value.check)} ${reason.slice(0, 1500)}`).toBe(true);
  }, TIMEOUT);
});
