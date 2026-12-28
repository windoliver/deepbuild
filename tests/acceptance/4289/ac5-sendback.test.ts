import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommandCheck, type CommandRun } from '../../../packages/checks-command/src/index.ts';
import { claimVerdict } from '../../../packages/gate/src/index.ts';
import { HOME, LOOP_TEST, REAL_HOME, VITEST, check, claimOf, copiesOf, loopProject, openWorld, readingHash, titlePrefix, type World } from './helpers.ts';

const ID = titlePrefix(5);
let world: World;
let run: CommandRun;
beforeAll(async () => {
  world = await openWorld();
  run = await runCommandCheck(check(world.host, loopProject(), VITEST));
}, 180_000);
afterAll(async () => { await world?.close(); });

describe(`${ID} the send-back for an overrun says where the run stood`, () => {
  it(`${ID} the send-back of criterion 1's claim quotes ${LOOP_TEST}'s frame or the live timer, names the reading by its hash, and writes every home folder as ~`, () => {
    expect(run.outcome).toBe('overran');
    const hash = readingHash(run);
    expect(hash, `a reading among ${JSON.stringify(run.evidence)}`).toBeDefined();
    const v = claimVerdict(claimOf('loop-suite', copiesOf(run, 3)));
    expect(v.outcome).toBe('FAIL');
    const text = v.send_backs.map((b) => b.smallest ?? '').join('\n');
    expect(text, 'the send-back quotes the frame or the handle').toMatch(new RegExp(`${LOOP_TEST.replace('.', '\\.')}|\\btimer\\b`, 'i'));
    expect(text, 'the send-back names the reading by its hash').toContain(hash!);
    for (const home of [HOME, HOME.replace(/^\/private/, ''), REAL_HOME]) expect(text).not.toContain(home);
    if (text.includes(LOOP_TEST)) expect(text).toMatch(/~\/work\//);
  });
});
