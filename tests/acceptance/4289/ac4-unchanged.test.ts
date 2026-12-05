import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommandCheck, type CommandRun } from '../../../packages/checks-command/src/index.ts';
import { claimVerdict } from '../../../packages/gate/src/index.ts';
import { VITEST, check, claimOf, copiesOf, loopProject, noReadingEntry, openWorld, passingProject, readingEntry, sha256, stubReader, stopByPid, titlePrefix, withStubReader, type World } from './helpers.ts';

const ID = titlePrefix(4);
let world: World;
let read: CommandRun;
let unread: CommandRun;
beforeAll(async () => {
  world = await openWorld();
  read = await runCommandCheck(check(world.host, loopProject(), VITEST));
  const stub = stubReader();
  unread = await withStubReader(stub.path, () => runCommandCheck(check(world.host, loopProject(), VITEST)));
  stopByPid(stub.pids());
}, 240_000);
afterAll(async () => { await world?.close(); });

const sameFailures = (r: CommandRun) => r.failures.map(({ test, file, line, assertion, message, unended }) => ({ test, file, line, assertion, message, unended }));
const verdictOf = (runs: CommandRun[]) => claimVerdict(claimOf('loop-suite', runs));

describe(`${ID} a reading changes no run's outcome and no verdict`, () => {
  it(`${ID} a run with a reading and one with no_reading end alike, and three of either FAIL naming the deadline while an overrun and a pass are INCONCLUSIVE`, async () => {
    expect(readingEntry(read), `a reading among ${JSON.stringify(read.evidence)}`).toBeDefined();
    expect(noReadingEntry(unread), `a no_reading among ${JSON.stringify(unread.evidence)}`).toBeDefined();
    expect([read.outcome, read.exit?.cause, read.testsRun]).toEqual(['overran', 'deadline', 0]);
    expect([unread.outcome, unread.exit?.cause, unread.testsRun]).toEqual(['overran', 'deadline', 0]);
    expect(sameFailures(read)).toEqual(sameFailures(unread));
    const pass = await runCommandCheck(check(world.host, passingProject(), VITEST, { deadline: 120_000 }));
    expect(pass.outcome).toBe('passed');
    for (const r of [read, unread]) {
      const three = verdictOf(copiesOf(r, 3));
      expect(three.outcome).toBe('FAIL');
      expect(three.reasons.join('\n')).toContain('overran its deadline 5 s');
      expect(verdictOf([r, pass]).outcome).toBe('INCONCLUSIVE');
    }
  }, 240_000);

  it(`${ID} a run that passes before its deadline reads nothing, and its evidence is the merge base's, its output's two digests`, async () => {
    const pass = await runCommandCheck(check(world.host, passingProject(), VITEST, { deadline: 120_000 }));
    expect(pass.outcome).toBe('passed');
    expect(pass.evidence).toEqual([`stdout ${sha256(pass.output.stdout)}`, `stderr ${sha256(pass.output.stderr)}`]);
    expect((pass as CommandRun & { reading?: unknown }).reading ?? null).toBeNull();
  }, 180_000);
});
