import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, SIZE, arr, atQuarter, deepShow, liveView, none, obj, putEvidence, requireMetal, seconds, sheetFailure, shown, storedFrame, str, useBins, useDir,
} from './helpers.ts';

const bin = useBins();
const dir = useDir();
const TIMES = [atQuarter(2), atQuarter(4), atQuarter(6)];
const SIDES = ['play', 'seek'] as const;

describe('#2411 each side of seek against play draws the paper\'s sheet as the live view does', () => {
  it('at 0.5 s, 1 s and 1.5 s of a document on paper with tooth and age under a camera dollying across it, the play side\'s and the seek side\'s GPU pixel hashes each equal the live view\'s frame\'s at that time', () => {
    requireMetal();
    const live = liveView(bin('deep-gpu'), dir(), TIMES);
    const evidence = join(dir(), 'evidence');
    const bytes = TIMES.map((t) => putEvidence(evidence, live.get(t)!.rgba));
    const [hashed, compared] = deepShow(bin('deep-show'), evidence, [
      { call: 'pixel_hash', frames: bytes.map((b) => ({ size: [...SIZE], format: 'rgba8', bytes: b })) },
      { call: 'determinism', doc: DOC, display_hz: 144, at_times: TIMES, compare: 'same_machine' },
    ]);
    expect(hashed!['outcome'], `deep-show hashes the live view's frames on the GPU: ${shown(hashed)}`).toBe('hashed');
    const liveHash = arr(hashed!['hashes'], 'pixel_hash: hashes').map((h, i) => str(obj(h, `pixel_hash: hashes[${i}]`)['gpu'], `the live view's frame at ${seconds(TIMES[i]!)}: its GPU pixel hash`));
    expect(compared!['outcome'], `seek against play is compared: ${shown(compared)}`).toBe('compared');
    const rows = arr(compared!['frames'], 'determinism: frames').map((f, i) => obj(f, `determinism: frames[${i}]`));
    expect(rows.map((r) => r['t']), 'one comparison per time asked, in order').toEqual(TIMES);
    const failures: string[] = [];
    rows.forEach((row, i) => {
      const t = TIMES[i]!;
      for (const side of SIDES) {
        const s = obj(row[side], `the ${side} side at ${seconds(t)}`);
        const hash = str(s['pixel_hash'], `the ${side} side at ${seconds(t)}: pixel_hash`);
        if (hash === liveHash[i]) continue;
        const detail = sheetFailure(`the ${side} side at ${seconds(t)}`, storedFrame(evidence, s['pixels'], `the ${side} side at ${seconds(t)}`), live.get(t)!);
        failures.push(`the ${side} side at ${seconds(t)} hashes ${hash}, the live view's frame ${liveHash[i]}${detail ? `; ${detail}` : ''}`);
      }
    });
    none(failures, 'each side of seek against play draws the paper\'s sheet as the live view does');
  });
});
