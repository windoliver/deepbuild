import { describe, expect, it } from 'vitest';
import { blocked, byId, driveBinary, MIN, Replica, requireMacos, sessionAt, SESSIONS, useCleanup, writes, type HubCall } from '../1462/helpers.ts';

useCleanup();

const CRITERION = '#4710.c0501fcd';
const WORDS = 'hello there';
const PAGE = sessionAt(SESSIONS.A.id);

const carrying = (calls: readonly HubCall[]): HubCall[] => writes(calls).filter((c) => JSON.stringify(c.params ?? {}).includes(WORDS));
const shown = (calls: readonly HubCall[]): string => JSON.stringify(calls.map((c) => ({ method: c.method, params: c.params })));

async function wordsSentBy(send: (r: Replica) => Promise<unknown>): Promise<HubCall[]> {
  requireMacos();
  const r = await Replica.on(await driveBinary());
  try {
    await r.open(PAGE);
    const opened = await r.see();
    if (opened.address !== PAGE) blocked(`the replica didn't open ${PAGE}: it shows ${JSON.stringify(opened.address)}`);
    await r.click({ id: 'box-draft' }, 'a click on the box (box-draft)');
    await r.type(WORDS);
    const typed = await r.see();
    if (byId(typed.snapshot, 'box-draft')?.value !== WORDS) blocked(`the words typed aren't in the box: box-draft reads ${JSON.stringify(byId(typed.snapshot, 'box-draft')?.value)}`);
    const hub = typed.hub ?? blocked('deep_drive\'s see reply has no `hub` list of what the app sent its hub');
    if (carrying(hub).length) blocked(`typing alone already sent the words: ${shown(carrying(hub))}`);
    const before = hub.length;
    await send(r);
    await r.pass(2000);
    const after = await r.see();
    return carrying((after.hub ?? []).slice(before));
  } finally {
    await r.stop();
  }
}

describe(`${CRITERION} one Return in the box on a session's page sends its words to the hub once`, () => {
  it(`${CRITERION}: a click on box-draft, "${WORDS}" typed and one Return (act press enter) make exactly one hub call carrying the words`, async () => {
    const sent = await wordsSentBy((r) => r.press('enter'));
    expect(sent.length, `one Return on ${PAGE} made ${sent.length} hub calls carrying "${WORDS}", not one: ${shown(sent)}`).toBe(1);
  }, 30 * MIN);

  it(`${CRITERION}: a click on box-send, the control, makes exactly one hub call carrying the words`, async () => {
    const sent = await wordsSentBy((r) => r.click({ id: 'box-send' }, 'a click on the box\'s send control (box-send)'));
    expect(sent.length, `one click on box-send on ${PAGE} made ${sent.length} hub calls carrying "${WORDS}", not one: ${shown(sent)}`).toBe(1);
  }, 30 * MIN);
});
