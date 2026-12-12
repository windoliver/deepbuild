import { describe, it } from 'vitest';
import {
  AC, CANVAS, JUMP, JUMP_MOTION, KEY, PLACED, PLACED_BOUNDS, STILL_SIZE, TIMEOUT, anchorOf, boundsShown, boundsWhere, clipMade, decodePng, drawsSince,
  failsNaming, none, notDone, opaqueBounds, overlap, ranJump, sha256, shaOf, show, statusOf, still, storedFrames, stored, transformProblems,
} from './helpers.ts';

const PEAK = JUMP.indexOf(Math.max(...JUMP));
const PEAK_LIFT = Math.max(...JUMP) / PLACED.scale;
const WHAT = 'the jump clip of the 740 × 640 still';

function requestProblems(body: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (show(body.size) !== show([CANVAS, CANVAS])) out.push(`${WHAT}: the draw asks size ${show(body.size)}, not [720, 720]`);
  if (body.key !== KEY) out.push(`${WHAT}: the draw asks key ${show(body.key)}, not ${KEY}`);
  if (show(body.motion) !== show(JUMP_MOTION)) out.push(`${WHAT}: the draw asks motion ${show(body.motion)}, not ${show(JUMP_MOTION)}`);
  let picture;
  try { picture = decodePng(Buffer.from(String(body.image ?? ''), 'base64')); } catch (e) { return [...out, `${WHAT}: the draw's image isn't a PNG: ${(e as Error).message}`]; }
  if (picture.width !== CANVAS || picture.height !== CANVAS) return [...out, `${WHAT}: the request picture is ${picture.width} × ${picture.height}, not 720 × 720`];
  const p = picture.rgba;
  const b = boundsWhere(picture, (i) => !(p[i * 4] === 255 && p[i * 4 + 1] === 0 && p[i * 4 + 2] === 255 && p[i * 4 + 3] === 255));
  const near = b && Math.max(Math.abs(b.x0 - PLACED_BOUNDS.x0), Math.abs(b.y0 - PLACED_BOUNDS.y0), Math.abs(b.x1 - PLACED_BOUNDS.x1), Math.abs(b.y1 - PLACED_BOUNDS.y1)) <= 1;
  if (!near) out.push(`${WHAT}: the request picture's pixels other than the flat key lie in ${boundsShown(b)}, not within 1 px of the still placed at scale 0.8 and offset [64, 40], ${boundsShown(PLACED_BOUNDS)}`);
  return out;
}

async function placedProblems(plant?: string): Promise<string[]> {
  const { w, r, from } = await ranJump(plant);
  const asked = drawsSince(w, from);
  const problems = asked.length === 1 ? requestProblems(asked[0]!) : [`${WHAT}: the provider got ${asked.length} POST /v1/draw, not one`];
  if (statusOf(r) !== 'done') return [...problems, notDone(r, WHAT)];
  problems.push(...transformProblems(w, r, PLACED, WHAT));
  const clip = shaOf(r, 'clip');
  const kept = stored(w, clip);
  if (!kept || sha256(kept) !== clip) problems.push(`${WHAT}: the evidence store holds no clip under ${clip || 'no hash'}`);
  for (const name of ['frame.0', 'record']) {
    const made = clipMade(w, r, name);
    if (made.asset !== clip) problems.push(`${WHAT}: ${name}'s made_by.clip.asset is ${show(made.asset)}, not the stored clip ${clip}`);
    if (made.key !== KEY) problems.push(`${WHAT}: ${name}'s made_by.clip.key is ${show(made.key)}, not ${KEY}`);
  }
  const { images } = storedFrames(w, r, WHAT, problems);
  if (images.length !== JUMP.length) problems.push(`${WHAT}: the flipbook holds ${images.length} frames, not one for each of the clip's ${JUMP.length}`);
  const wrong = images.findIndex((f) => f.width !== STILL_SIZE[0] || f.height !== STILL_SIZE[1]);
  if (wrong >= 0) problems.push(`${WHAT}: frame.${wrong} is ${images[wrong]!.width} × ${images[wrong]!.height}, not 740 × 640, the still's size`);
  const reference = still();
  const first = images[0];
  if (first) {
    const o = overlap(first, reference);
    if (o < 0.9) problems.push(`${WHAT}: frame.0's opaque area overlaps the still's by ${o.toFixed(3)}, under 0.9`);
    const [a, b] = [opaqueBounds(first), opaqueBounds(reference)!];
    const [fa, sa] = [a ? anchorOf(a) : [NaN, NaN], anchorOf(b)];
    if (!(Math.abs(fa[0]! - sa[0]) <= 1 && Math.abs(fa[1]! - sa[1]) <= 1)) problems.push(`${WHAT}: frame.0's anchor, the bottom centre of its opaque area, is (${fa.join(', ')}), not within 1 px of the still's (${sa.join(', ')})`);
  }
  const peak = images[PEAK];
  if (peak) {
    const b = opaqueBounds(peak);
    const lift = b ? peak.height - b.y1 : NaN;
    if (!(Math.abs(lift - PEAK_LIFT) <= 1)) problems.push(`${WHAT}: at the top of the jump frame.${PEAK} stands ${lift} px above its ground, not ${PEAK_LIFT}`);
  }
  const readings = clipMade(w, r, 'frame.0').readings;
  const read = readings && typeof readings === 'object' ? (readings as Record<string, unknown>).first_frame : undefined;
  if (typeof read !== 'number' || read < 0.9) problems.push(`${WHAT}: made_by.clip.readings.first_frame is ${show(read)}, not 0.9 or more`);
  return problems;
}

describe(`${AC[1]} a clip of the still placed at scale 0.8 and offset [64, 40] comes back at the still's size and anchor`, () => {
  it(`${AC[1]} a recorded jump of the 740 × 640 still, asked at scale 0.8 and offset [64, 40] on a 720 px canvas, comes back as 12 frames of 740 × 640 whose first overlaps the still by 0.9 or more with its anchor within 1 px, the jump kept 60 px high`, async () => {
    none(await placedProblems(), 'the jump clip');
  }, TIMEOUT);

  it(`${AC[1]} planted clip-crops-to-bounds crops each frame to its own opaque bounds, gives frames of another size whose jump stays on the ground, and fails naming the first frame`, async () => {
    const problems = await placedProblems('clip-crops-to-bounds');
    failsNaming(problems, /frame\.0 is \d+ × \d+, not 740 × 640/, 'the jump clip under clip-crops-to-bounds');
    failsNaming(problems, new RegExp(`frame\\.${PEAK} stands \\d px above its ground`), 'the jump clip under clip-crops-to-bounds');
  }, TIMEOUT);
});
