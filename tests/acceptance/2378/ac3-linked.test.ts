import { describe, expect, it } from 'vitest';
import { LINKED, LINKED_ASSETS, TAG, mergeExpected, sha256 } from './fixtures.ts';
import { TIMEOUT, clipFrames, decodePng, imported, namedIn, none, pixelProblems, type Ran } from './helpers.ts';

const frameOutputs = (ran: Ran): string[] => Object.keys(ran.outputs).filter((n) => /^frame\.\d+$/.test(n)).sort();

function linkedProblems(ran: Ran): string[] {
  const frames = clipFrames(ran, TAG);
  if (typeof frames === 'string') return [frames];
  const out: string[] = [];
  if (frames.length !== 3) return [`the clip ${TAG} shows ${frames.length} frames, where the file has 3`];
  const hashes = frames.map((n) => (ran.outputs[`frame.${n}`] ? sha256(ran.outputs[`frame.${n}`]!) : `no output frame.${n}`));
  if (hashes[0] !== hashes[1]) out.push(`frames 1 and 2, whose cels are linked, name ${hashes[0]} and ${hashes[1]}, where they name one image asset hash`);
  if (hashes[2] === hashes[0]) out.push(`frame 3, a cel of its own, names the linked frames' hash ${hashes[0]}`);
  frames.forEach((n, f) => {
    const bytes = ran.outputs[`frame.${n}`];
    out.push(...pixelProblems(bytes ? decodePng(bytes) : `no output frame.${n}`, mergeExpected(LINKED, f), LINKED.width, LINKED.height, `frame ${f + 1} (frame.${n})`).slice(0, 1));
  });
  const assets = frameOutputs(ran);
  if (assets.length !== LINKED_ASSETS) out.push(`${assets.length} frame image assets (${assets.join(', ')}), where the fixture's 3 frames, 2 of them linked, make ${LINKED_ASSETS}`);
  const held = Object.values(ran.outputs).filter((b) => sha256(b) === hashes[0]).length;
  if (held !== 1) out.push(`the outputs hold the linked frames' bytes ${held} times, where the store holds them once`);
  return out;
}

describe('AC3 #2378.a5e2c465 linked cels name one image asset', () => {
  it('AC3 #2378.a5e2c465 the linked fixture\'s frames 1 and 2, whose cels are linked, name one image asset hash, frame 3 another, and the outputs hold the linked frames\' bytes once: 2 frame image assets', () => {
    expect(LINKED.layers[0]!.cels[1], 'the fixture: frame 2\'s cel links to frame 1\'s').toEqual({ link: 0 });
    none(linkedProblems(imported(LINKED, 'merge')), 'the linked frames name one stored asset');
  }, TIMEOUT);

  it('AC3 #2378.a5e2c465 planted writes_linked_apart writes frames 1 and 2 as two outputs of the same bytes, 3 frame image assets, and fails the fixture\'s count of 2', () => {
    const planted = imported(LINKED, 'merge', 'writes_linked_apart');
    const frames = clipFrames(planted, TAG);
    expect(Array.isArray(frames) && new Set(frames).size, 'the planted importer writes each frame apart').toBe(3);
    const [a, b] = (frames as number[]).map((n) => planted.outputs[`frame.${n}`]);
    expect(a && b && a.equals(b), 'its frames 1 and 2 are two outputs of the same bytes, stored twice').toBe(true);
    namedIn(linkedProblems(planted), [/^3 frame image assets\b/, /\bmake 2\b/], 'the asset count of planted writes_linked_apart');
    none(linkedProblems(imported(LINKED, 'merge')), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
