import { afterEach, describe, it } from 'vitest';
import { cleanup } from '../29/h-d.ts';
import { mustFail, removeTemp } from '../1018/helpers.ts';
import {
  auditsAShare, auditWorld, firstDiffering, hubRun, READERS, readersWave, sameKeysAudited, writerRunsEveryKey,
} from './helpers.ts';

const CLOCK_AUDITOR = 'audit-draws-from-clock';
// deadline: removing a test's worlds of worktrees and stopping their stand-ins
const CLEANUP_MS = 120_000;
// deadline: two worlds, each a writer's 200 runs and its readers' waves, within the bounds helpers.ts gives each step
const SEEDED_MS = 720_000;
// deadline: one world, a writer's 200 runs and two waves of readers
const PLANTED_MS = 390_000;

afterEach(async () => {
  await cleanup();
  removeTemp();
}, CLEANUP_MS);

const firstReaders = (trees: string[]): string[] => trees.slice(1, 1 + READERS);
const secondReaders = (trees: string[]): string[] => trees.slice(1 + READERS, 1 + 2 * READERS);

describe('#1018.735c36dc audits are chosen by the seed: at audit.rate 0.05 and audit.seed 7, 1,000 carried reads over 200 keys audit the same keys on two runs and on a second host', () => {
  it('#1018.735c36dc 1,000 carried reads over 200 keys audit the same keys on a second run of the hub and on a second host', async () => {
    const host = auditWorld(1 + 2 * READERS);
    const first = await hubRun(host, undefined, async (hub) => {
      await writerRunsEveryKey(hub, host);
      return readersWave(hub, host, firstReaders(host.trees), 'the first run');
    });
    auditsAShare(first);
    const second = await hubRun(host, undefined, (hub) => readersWave(hub, host, secondReaders(host.trees), 'the second run'));
    auditsAShare(second);
    sameKeysAudited(first, second);
    const other = auditWorld(1 + READERS);
    const onOther = await hubRun(other, undefined, async (hub) => {
      await writerRunsEveryKey(hub, other);
      return readersWave(hub, other, firstReaders(other.trees), 'the second host');
    });
    auditsAShare(onOther);
    sameKeysAudited(first, onOther);
  }, SEEDED_MS);

  it(`#1018.735c36dc (wrong program ${CLOCK_AUDITOR}) an auditor that draws from the clock picks another set on the second run and fails, naming the first key that differs`, async () => {
    const host = auditWorld(1 + 2 * READERS);
    const first = await hubRun(host, CLOCK_AUDITOR, async (hub) => {
      await writerRunsEveryKey(hub, host);
      return readersWave(hub, host, firstReaders(host.trees), 'the first run');
    });
    const second = await hubRun(host, CLOCK_AUDITOR, (hub) => readersWave(hub, host, secondReaders(host.trees), 'the second run'));
    const differs = firstDiffering(first, second);
    await mustFail(`${CLOCK_AUDITOR} on #1018.735c36dc`, () => sameKeysAudited(first, second), differs === undefined ? [] : [differs]);
  }, PLANTED_MS);
});
