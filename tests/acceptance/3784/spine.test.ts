import { availableParallelism, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { AC2, AC3, commitOrBlocked, current, firstParentLine, ID, landings, run567, SPINE, stamp, WRITTEN, written } from './helpers.ts';

describe(`${ID} docs/spine.json names merges main holds, under the same tree and times`, () => {
  it(`${ID} every merge ${SPINE} names is on main's first-parent line from HEAD`, () => {
    const line = firstParentLine();
    const named = landings(current());
    expect(named.length, `${ID} ${SPINE} names no merge`).toBeGreaterThan(0);
    const off = named.filter((l) => !line.has(l.merge)).map((l) => `#${l.task} (landed by #${l.issue}): ${l.merge} isn't on main's first-parent line from HEAD`);
    expect(off, off.join('\n')).toEqual([]);
  }, 60_000);

  it(`${ID} each merge ${SPINE} names in place of the one ${WRITTEN} recorded has that one's tree, author time and commit time`, () => {
    const before = landings(written());
    const now = landings(current());
    const shape = (ls: typeof now) => ls.map((l) => `#${l.task} by #${l.issue}`);
    expect(shape(now), `${ID} ${SPINE} must list the same tasks and landings as ${WRITTEN} wrote, so each merge it names replaces one`).toEqual(shape(before));
    const replaced = now.map((l, i) => ({ ...l, old: before[i]!.merge })).filter((l) => l.merge !== l.old);
    const differ: string[] = [];
    for (const l of replaced) {
      commitOrBlocked(l.old, `#${l.task}'s merge as ${WRITTEN} recorded it`);
      const was = stamp(l.old);
      const is = stamp(l.merge);
      if (is !== was) differ.push(`#${l.task} (landed by #${l.issue}): ${l.merge} has ${is ?? 'no commit here'}; the ${l.old} it replaces has ${was}`);
    }
    expect(differ, differ.join('\n')).toEqual([]);
  }, 60_000);

  it(`${ID} the recorded start, landing and days are unchanged from ${SPINE} as ${WRITTEN} wrote it`, () => {
    const before = written();
    const now = current();
    expect({ started: now.started, landed: now.landed, days: now.days }, `${ID} ${SPINE}'s start, landing and days must be those ${WRITTEN} recorded`).toEqual({ started: before.started, landed: before.landed, days: before.days });
  }, 60_000);

  it(`${ID} #567's AC2 and AC3 fast tests (tests/acceptance/567/fast.test.ts) pass on this checkout`, () => {
    const { tests, shown } = run567();
    const ours = tests.filter((t) => t.name.includes(AC2) || t.name.includes(AC3) || t.name.startsWith('file: '));
    expect(ours.some((t) => t.name.includes(AC2)) && ours.some((t) => t.name.includes(AC3)), `${ID} #567's AC2 and AC3 fast tests must both run: ${shown}`).toBe(true);
    const unrun = ours.filter((t) => t.status !== 'passed' && /Test timed out in \d+ms/.test(t.why));
    const failed = ours.filter((t) => t.status !== 'passed' && !unrun.includes(t)).map((t) => `${t.status}: ${t.name}: ${t.why}`);
    expect(failed, failed.join('\n')).toEqual([]);
    if (unrun.length) throw Error(`INCONCLUSIVE: ${ID} ${unrun.length} of #567's AC2 and AC3 fast tests timed out before judging (1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores): ${unrun.map((t) => t.name).join('; ')}`);
  }, 600_000);
});
