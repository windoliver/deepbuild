import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ITEM, board, render, sessionLine, stored } from '../3467/helpers.ts';
import { requestsOf, shownOf, unknownPlant, type JsonValue } from '../3467/judges.ts';
import { FLICKS, TIMEOUT, blocked, journey, reference, sixty, useBinary, useTemp, vp9Decodes, type Reference } from './helpers.ts';

const renderBin = useBinary('deep-canvas-render');
const showBin = useBinary('deep-show');
const temp = useTemp('3464-seek');
const SEEK_FROM_START = 'seek_decodes_from_start';

function seekProblem(answer: JsonValue | undefined, target: number, key: number): string | null {
  const requests = requestsOf(answer, ITEM, 'session');
  if (typeof requests === 'string') return requests;
  const shown = shownOf(answer, ITEM, 'session');
  if (typeof shown === 'string') return shown;
  if (shown[0]?.frame !== target) return `the seek shows frame ${shown[0]?.frame ?? 'none'} first, not frame ${target}`;
  const at = requests.findIndex((r) => r.frame === target);
  if (at < 0) return `no request asks for frame ${target}: ${JSON.stringify(requests.slice(0, 8))}`;
  const count = requests.slice(0, at + 1).reduce((sum, r) => sum + r.samples, 0);
  return count === target - key + 1 ? null : `the seek to frame ${target} decoded ${count} frames, not the ${target - key + 1} from the key frame ${key} before it`;
}

function setup(dir: string): { ref: Reference; target: number; key: number; line: (planted?: string) => ReturnType<typeof sessionLine> } {
  const path = sixty(dir);
  const ref = reference(path);
  const ms = (k: number): number => (ref.pts[k]! * ref.tb[0] * 1000) / ref.tb[1];
  if (ref.pts.length !== 900 || ms(899) < 59_000) blocked(`the 60 s fixture didn't come out as its recipe says: ${ref.pts.length} frames, the last at ${ms(899)} ms`);
  const target = ref.pts.findIndex((_, k) => ms(k) >= 59_500);
  const key = Math.max(...ref.keys.filter((k) => k <= target));
  if (key === 0) blocked(`the 60 s fixture has no key frame but frame 0 before frame ${target} (key frames ${ref.keys.join(', ')}), so a seek from the start can't be told apart`);
  const { store, sha } = stored(dir, path);
  const doc = board('seek', sha, [320, 240], 61);
  const t = (ref.pts[target]! * ref.tb[0] * FLICKS) / ref.tb[1];
  return { ref, target, key, line: (planted) => sessionLine(doc, store, [t], planted) };
}

describe('#3464 a seek in a WebM decodes from the key frame before it', () => {
  it('#3464.f70b3d9c a seek to the last second of a 60 s WebM decodes from the key frame before it and no frame earlier', () => {
    const dir = temp();
    vp9Decodes(showBin(), join(dir, 'evidence'), join(dir, 'gate'), journey());
    const { target, key, line } = setup(dir);
    const [answer] = render(renderBin(), 'session', [line()], `a session seeking to frame ${target}`);
    expect(seekProblem(answer, target, key), `the seek decodes frames ${key} to ${target}`).toBeNull();
  }, TIMEOUT);

  it('#3464.f70b3d9c a planted seek that decodes from the start fails the same count, naming it', () => {
    const dir = temp();
    vp9Decodes(showBin(), join(dir, 'evidence'), join(dir, 'gate'), journey());
    const { target, key, line } = setup(dir);
    const [answer] = render(renderBin(), 'session', [line(SEEK_FROM_START)], `a session seeking to frame ${target}, planted ${SEEK_FROM_START}`);
    expect(unknownPlant(answer), `the planted seek \`${SEEK_FROM_START}\` is in this binary (README: Planted programs); session answered ${JSON.stringify(answer)}`).toBe(false);
    expect(seekProblem(answer, target, key) ?? 'no failure: the planted seek passed', 'the count fails on the planted seek, naming it').toMatch(new RegExp(`decoded ${target + 1} frames`));
  }, TIMEOUT);
});
