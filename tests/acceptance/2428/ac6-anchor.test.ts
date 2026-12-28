import { describe, it } from 'vitest';
import { CLEAR, at, characterSets, frameOf, type Art, type Xy } from './fixtures.ts';
import { AC, castHolds, inconclusive, linuxCast, none, pngOf, show, type Cast } from './helpers.ts';

const P: Xy = [160, 120];
const INPUT = { reference: 'idle', heights: { walk: 1 } };
const WANT = { idle: { height: 34, feet: [13, 18], anchor: [16, 43] }, walk: { height: 34, feet: [24, 29], anchor: [27, 55] } };

function placed(frame: Art, anchor: number[]): Set<string> {
  const out = new Set<string>();
  for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) if (at(frame, x, y) !== CLEAR) out.add(`${P[0] + x - anchor[0]!},${P[1] + y - anchor[1]!}`);
  return out;
}

function shiftAcross(c: Cast): string[] {
  const s = characterSets();
  const [idle, walk] = [c.cast['idle']?.anchor, c.cast['walk']?.anchor];
  if (!Array.isArray(idle) || !Array.isArray(walk)) return [`castHolds records no anchor for idle or walk: ${show(c.cast)}`];
  const last = placed(frameOf(s.idle, s.idleSide, 1), idle);
  const first = placed(frameOf(s.walk, s.walkSide, 0), walk);
  const only = [...first].filter((p) => !last.has(p));
  const gone = [...last].filter((p) => !first.has(p));
  return only.length || gone.length ? [`placed at (${P.join(', ')}) by their anchors, walk's first frame differs from idle's last in ${only.length + gone.length} world pixels, first ${only[0] ?? gone[0]}`] : [];
}

describe(`${AC[6]} feet 6 cells wide, and two sets of one character placed by the anchor`, () => {
  it(`${AC[6]} feet 6 cells wide read anchors [16, 43] and [27, 55], each a half cell rounded up, the same on macOS arm64 and Linux x86_64, and idle's last frame and walk's first, placed by them, cover the same world pixels`, async () => {
    const s = characterSets();
    const sprites = { idle: pngOf(s.idle), walk: pngOf(s.walk) };
    const mac = await castHolds(sprites, INPUT);
    const failures: string[] = [];
    const unrun: string[] = [];
    if (`${process.platform}-${process.arch}` !== 'darwin-arm64') unrun.push(`this host is ${process.platform}-${process.arch}, not macOS arm64`);
    if (mac.failures.length) failures.push(`castHolds fails the sets: ${mac.failures.join(' | ')}`);
    if (show(mac.cast) !== show(WANT)) failures.push(`castHolds reads ${show(mac.cast)}, not ${show(WANT)}`);
    failures.push(...shiftAcross(mac));
    const linux = linuxCast(sprites, INPUT);
    if ('absent' in linux) unrun.push(`Linux x86_64 wasn't run: ${linux.absent}`);
    else if ('failed' in linux) failures.push(linux.failed);
    else {
      if (linux.ran.triple !== 'linux-x64') failures.push(`the Linux run in ${linux.ran.image} reports ${linux.ran.triple}, not linux-x64`);
      if (show({ failures: linux.ran.failures, cast: linux.ran.cast }) !== show(mac)) failures.push(`castHolds on linux-x64 in ${linux.ran.image} reads ${show(linux.ran)}, and on this host ${show(mac)}`);
    }
    console.log(`${AC[6]}: castHolds ${show(mac)}${'ran' in linux ? `; linux-x64 in ${linux.ran.image}` : ''}`);
    none(failures, 'the anchors of the two sets');
    if (unrun.length) inconclusive(unrun.join('; '));
  });
});
