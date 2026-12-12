import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, SIZE, arr, atQuarter, deepShow, documentLookStillsMatchingWindow, none, obj, putEvidence, requireMetal, seconds, sheetFailure, shown, storedFrame, str, useBins, useDir, windowShotLook,
} from './helpers.ts';

const bin = useBins();
const dir = useDir();
const TIMES = [atQuarter(2), atQuarter(4), atQuarter(6)];
const SIDES = ['play', 'seek'] as const;

describe('#5244 each side of seek against play draws the paper of the look a film\'s shot names', () => {
  it('at 0.5 s, 1 s and 1.5 s of a 2D film whose one shot names its own drawing look, the play side\'s and the seek side\'s GPU pixel hashes each equal the app window\'s film2d frame\'s at that time', () => {
    requireMetal();
    documentLookStillsMatchingWindow(bin, dir(), TIMES);
    const window = windowShotLook(bin('deep-gpu'), dir(), TIMES);
    const evidence = join(dir(), 'evidence-seek');
    const bytes = TIMES.map((t) => putEvidence(evidence, window.get(t)!.rgba));
    const [hashed, compared] = deepShow(bin('deep-show'), evidence, 'shot-look', [
      { call: 'pixel_hash', frames: bytes.map((b) => ({ size: [...SIZE], format: 'rgba8', bytes: b })) },
      { call: 'determinism', doc: DOC, display_hz: 144, at_times: TIMES, compare: 'same_machine' },
    ]);
    expect(hashed!['outcome'], `deep-show hashes the app window's frames on the GPU: ${shown(hashed)}`).toBe('hashed');
    const windowHash = arr(hashed!['hashes'], 'pixel_hash: hashes').map((h, i) => str(obj(h, `pixel_hash: hashes[${i}]`)['gpu'], `the app window's frame at ${seconds(TIMES[i]!)}: its GPU pixel hash`));
    expect(compared!['outcome'], `seek against play is compared: ${shown(compared)}`).toBe('compared');
    const rows = arr(compared!['frames'], 'determinism: frames').map((f, i) => obj(f, `determinism: frames[${i}]`));
    expect(rows.map((r) => r['t']), 'one comparison per time asked, in order').toEqual(TIMES);
    const failures: string[] = [];
    rows.forEach((row, i) => {
      const t = TIMES[i]!;
      for (const side of SIDES) {
        const s = obj(row[side], `the ${side} side at ${seconds(t)}`);
        const hash = str(s['pixel_hash'], `the ${side} side at ${seconds(t)}: pixel_hash`);
        if (hash === windowHash[i]) continue;
        const detail = sheetFailure(`the ${side} side at ${seconds(t)}`, storedFrame(evidence, s['pixels'], `the ${side} side at ${seconds(t)}`), window.get(t)!);
        failures.push(`the ${side} side at ${seconds(t)} hashes ${hash}, the app window's frame ${windowHash[i]}${detail ? `; ${detail}` : ''}`);
      }
    });
    none(failures, 'each side of seek against play draws the shot\'s own paper as the app window does');
  });
});
