import { describe, it } from 'vitest';
import { HASH_INTERVAL, MATCH_STEPS, busyMatch, busyRelay, yardDoc } from './fixtures.ts';
import { AC, FULL, TIMEOUT, none, playMatch, replayRecords, rowsFailing, sameHashes, useBuilds, useChildren, useTemp, worldRows, type Copy4039 } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const LEAST_ROLLBACKS = 50;
const LEAST_CROSSING = 10;

const crossingTransitions = (c: Copy4039): number => {
  const changed = new Set(worldRows(c).filter((r) => r.stateChanges > 0).map((r) => r.step));
  return (c.rolledBack ?? []).filter((r) => [...changed].some((s) => s >= r.to && s <= r.from)).length;
};

describe(`${AC[3]} a 3,600-step two-player match with rollbacks against a straight replay`, () => {
  it(`${AC[3]} 50 or more rollbacks, many across wake and sleep transitions, in a 3,600-step two-player match equal each copy's straight replay at every hash interval`, async () => {
    const document = yardDoc();
    const copies = await playMatch(builds.show(), temp(), 'AC3 the match', { document, steps: MATCH_STEPS, plays: busyMatch(), relay: busyRelay });
    const f: string[] = [];
    const rollbacks = copies.reduce((n, c) => n + c.rollbacks, 0);
    if (rollbacks < LEAST_ROLLBACKS) f.push(`AC3: the match rolled back ${rollbacks} times (${copies.map((c) => `copy ${c.player} ${c.rollbacks}`).join(', ')}), fewer than ${LEAST_ROLLBACKS}`);
    for (const c of copies) f.push(...rowsFailing(c, 'AC3'));
    const crossing = copies.reduce((n, c) => n + crossingTransitions(c), 0);
    if (copies.every((c) => c.checkpoints !== null) && crossing < LEAST_CROSSING) f.push(`AC3: only ${crossing} rollbacks restored across a step whose checkpoint recorded a wake or sleep change, fewer than ${LEAST_CROSSING}`);
    const before = Math.min(...copies.map((c) => c.record?.confirmed ?? -1)) + 1;
    const replays = await replayRecords(builds.show(), temp(), document, copies, MATCH_STEPS, HASH_INTERVAL, 'AC3 the straight replays');
    const intervals = Math.floor(before / HASH_INTERVAL) - 1;
    copies.forEach((c, i) => f.push(...sameHashes(c, replays[i]!, `AC3 copy ${c.player}'s match and the straight replay of its record`, intervals)));
    none(f, 'the match with rollbacks equals its straight replay');
  }, TIMEOUT);
});
