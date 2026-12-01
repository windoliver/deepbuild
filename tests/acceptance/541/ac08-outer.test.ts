import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, atSeconds, blocked, criterion, named, none, prebuild, runInput, same, stickEntry, type Entry, type JsonObject } from './helpers.ts';
import { piece, shapedControls, sixtyHertz } from './fixtures.ts';

const CRITERION = "With `dead_zone` 0.2 and `outer` 0.9, a coarse stick whose raw x holds 0.9 writes 64, and one whose raw x holds 0.55 writes 32; a planted shaper that ignores `outer` writes 56 for the first and fails controls.agree's full-tilt speed (#940), naming the stick";
const AC = criterion(8, CRITERION);

prebuild('deep-input');

const DEAD_ZONE = 0.2;
const OUTER = 0.9;
const rescaled = (raw: number, outer: number): number => Math.min(1, Math.max(0, (raw - DEAD_ZONE) / (outer - DEAD_ZONE)));
const coarse = (raw: number, outer: number): number => Math.round(64 * rescaled(raw, outer));

function held(rawX: number): Entry[] {
  const doc = piece(`outer-${rawX}`, shapedControls({ outer: OUTER }), [sixtyHertz()]);
  const ops: JsonObject[] = [{ op: 'pad', stick: 'left', value: [rawX, 0], t: atSeconds(1) }, { op: 'advance', t: atSeconds(2) }];
  return runInput(doc, [60], ops, `the left stick's raw x held at ${rawX} with dead_zone 0.2 and outer 0.9`)[0]!.track.filter((e) => e.control === 'moves');
}

describe(`${AC} a stick's outer edge`, () => {
  it(`${AC} with dead_zone 0.2 and outer 0.9, a coarse stick whose raw x holds 0.9 writes 64, and one whose raw x holds 0.55 writes 32`, () => {
    expect([coarse(0.9, OUTER), coarse(0.55, OUTER), coarse(0.9, 1)], 'the criterion\'s values: 64, 32, and 56 for a shaper that ignores outer').toEqual([64, 32, 56]);
    const failures: string[] = [];
    for (const [raw, x] of [[0.9, 64], [0.55, 32]] as const) {
      const entries = held(raw);
      if (entries.length !== 1 || !same(entries[0]!.value, stickEntry('left', x, 0))) failures.push(`the stick left, raw x ${raw}: it writes ${entries.map(named).join('; ') || 'nothing'}, want one entry (${x}, 0)`);
    }
    none(failures, 'the left stick with dead_zone 0.2 and outer 0.9');
  });

  it(`${AC} a shaper that writes 56 at the outer edge fails controls.agree's full-tilt speed (#940), naming the stick`, () => {
    const manifest = join(REPO, 'packages', 'checks', 'playtest', 'deepbuild.json');
    const checks = existsSync(manifest) ? (JSON.parse(readFileSync(manifest, 'utf8')) as { checks?: string[] }).checks ?? [] : [];
    if (!checks.includes('controls.agree')) blocked('the playtest extension registers no check controls.agree (packages/checks/playtest/deepbuild.json): issue #940, which adds it, is open and waits on this issue. Unblock: land #940, then a blind redraft of this test runs its full-tilt speed on a piece whose stick holds raw x 0.9');
    blocked('controls.agree is registered, and this test was written before it existed. Unblock: a blind redraft of this test against #940\'s check');
  });
});
