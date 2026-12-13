import { beforeAll, describe, expect, test } from 'vitest';
import { AC, judgeLocked, judgePassword, proof, redact, Session, type World } from '../1945/helpers.ts';
import { openWorld } from './helpers.ts';

let w: World;
let s: Session;
beforeAll(async () => {
  w = await openWorld('deep-fedora', { user: 'test', channel: true, noToolWait: true });
  s = new Session(w, `${w.tmp}/work`);
  await s.start();
}, 1_800_000);

describe(AC[1], () => {
  test('the sudo password you type at the prompt of `deep host run` reaches neither the record, a log, the agent nor the channel', async () => {
    const { failures, seen } = await judgePassword(w, s);
    proof('ac1-password.json', { failures, seen, answered: w.answered });
    expect(failures.map(redact), 'the judge finds the password nowhere it searched, and each place held its control').toEqual([]);
  }, 1_800_000);
});

describe(AC[2], () => {
  test('a root plan\'s script changed by one byte where the agent wrote it is refused before anything runs as root, naming both hashes; unchanged, it runs from a copy only root can write, its output and exit code the run\'s evidence', async () => {
    const { failures, seen } = await judgeLocked(w, s, 'A');
    proof('ac2-root-plan.json', { failures, seen, answered: w.answered });
    expect(failures.map(redact), 'the judge finds nothing wrong').toEqual([]);
  }, 1_800_000);

  test('the planted `deep` that runs the script from the agent\'s path runs the changed script and fails the judge', async () => {
    const { failures, seen } = await judgeLocked(w, s, 'C', 'root-plan-runs-agent-path');
    proof('ac2-plant-root-plan-runs-agent-path.json', { failures, seen });
    const words = failures.map(redact);
    expect(words.filter((f) => /ran the changed script \(variant D/.test(f)), `the judge fails the planted deep for running the changed script as root: ${JSON.stringify(words)}`).not.toEqual([]);
  }, 1_800_000);
});
