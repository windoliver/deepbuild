import { describe, expect, it } from 'vitest';
import {
  ASKS, BOARD_COMMAND, HubLog, ID, MIN, SESSIONS, askAt, choose, commandChosen, focusRow, plainReplica, sessionAt, toList,
  useCleanup,
} from './helpers.ts';

useCleanup();

async function listAndOpenProblems(): Promise<string[]> {
  const r = await plainReplica();
  try {
    const log = new HubLog(r);
    const out = await log.since('the launch');
    await r.click({ id: ASKS.choice.handle }, 'a click on the choice\'s row');
    out.push(...await log.since(`a click on the list's row ${ASKS.choice.handle}`));
    if ((await r.see()).address !== askAt(ASKS.choice.handle)) out.push(`a click on ${ASKS.choice.handle}'s row opened ${JSON.stringify((await r.see()).address)}, not ${askAt(ASKS.choice.handle)}`);
    await r.click({ id: `session:${SESSIONS.D.id}` }, 'a click on session D\'s row');
    out.push(...await log.since(`a click on the list's row session:${SESSIONS.D.id}`));
    if ((await r.see()).address !== sessionAt(SESSIONS.D.id)) out.push(`a click on session D's row opened ${JSON.stringify((await r.see()).address)}, not ${sessionAt(SESSIONS.D.id)}`);
    if (await toList(r, true) && await focusRow(r, ASKS.push.handle)) {
      await r.press('enter');
      await r.pass(300);
      out.push(...await log.since(`Return on the list's row ${ASKS.push.handle}`));
    } else out.push(`the keyboard never reached the push's row ${ASKS.push.handle} in the list: focus is ${JSON.stringify(await r.focus())}`);
    await r.open(sessionAt(SESSIONS.A.id));
    await log.since('deep_drive\'s open');
    const missed = await choose(r, ASKS.push.question, 'return');
    if (missed) out.push(missed);
    else {
      out.push(...await log.since(`⌘K, "${ASKS.push.question}", Return`));
      if ((await r.see()).address !== askAt(ASKS.push.handle)) out.push(`⌘K, "${ASKS.push.question}", Return opened ${JSON.stringify((await r.see()).address)}, not ${askAt(ASKS.push.handle)}`);
    }
    await r.pass(3000);
    out.push(...await log.since('three seconds on the push\'s page after it opened'));
    return out;
  } finally {
    await r.stop();
  }
}

describe(`AC2 ${ID.select} Selecting any entry in ⌘K or the list never mutates the record, runs a plug-in action, approves an ask or sends to an agent`, () => {
  it(`AC2 choosing "${BOARD_COMMAND}" in ⌘K by Return or a click sends the hub nothing and drafts the command in the box`, async () => {
    expect([...await commandChosen('return'), ...await commandChosen('click')]).toEqual([]);
  }, 30 * MIN);

  it('AC2 opening asks and a session from the list by click and Return, and an ask from ⌘K, sends the hub nothing', async () => {
    expect(await listAndOpenProblems()).toEqual([]);
  }, 30 * MIN);

  it('AC2 wrong program: a ⌘K that runs a plug-in command on Return (plant-commandk-runs-command) fails, naming command.run', async () => {
    const failures = await commandChosen('return', 'plant-commandk-runs-command');
    expect(failures.join('\n'), 'the planted ⌘K runs the command it was given').toMatch(/choosing "Refresh board" in ⌘K by Return sent the hub command\.run/);
  }, 30 * MIN);
});
