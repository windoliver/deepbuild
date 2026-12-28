import { afterAll, describe, expect, it } from 'vitest';
import { CART, cleanup, ID, MIN, nameOf, pressSend, replicaOn, said, sendsIn, setBox, SHOP, typeInBox } from './helpers.ts';

afterAll(cleanup, 60_000);

const STEER = 'Also round the totals to whole cents';
const RULES = ['turn sounds off', 'mute'];
const TASK = 'Add a dark mode to the docs site';

async function sessionSteer(plant?: string): Promise<string[]> {
  const r = await replicaOn(`session/${CART}`, plant);
  const out: string[] = [];
  try {
    await typeInBox(r, STEER);
    const verb = nameOf((await r.see()).snapshot, 'box-send');
    if (!verb?.startsWith('Steer')) out.push(`on the session's page the box's send control reads ${said(verb)} before sending, not "Steer <session>"`);
    await pressSend(r);
    const { hub } = await r.close();
    const sends = sendsIn(hub ?? []);
    const notes = sends.filter((c) => c.method === 'session.note' && c.params.session === CART && c.params.text === STEER);
    if (notes.length !== 1) out.push(`Send on the session's page made ${notes.length} session.note calls to ${CART} with the words, not one: ${said(sends)}`);
    for (const c of sends.filter((c) => c.method !== 'session.note')) out.push(`Send on the session's page also made ${c.method} ${said(c.params)}`);
    return out;
  } finally {
    await r.stop();
  }
}

async function projectVerbs(plant?: string): Promise<string[]> {
  const r = await replicaOn(SHOP, plant);
  const out: string[] = [];
  try {
    for (const words of RULES) {
      await setBox(r, words);
      const verb = nameOf((await r.see()).snapshot, 'box-send');
      if (verb !== 'Draft change') out.push(`on ${SHOP}, "${words}" in the box reads ${said(verb)} on its send control, not "Draft change"`);
    }
    await setBox(r, TASK);
    const verb = nameOf((await r.see()).snapshot, 'box-send');
    if (verb !== 'New project') out.push(`on ${SHOP}, "${TASK}" in the box reads ${said(verb)} on its send control, not "New project"`);
    const { hub } = await r.close();
    for (const c of sendsIn(hub ?? [])) out.push(`typing alone sent ${c.method} ${said(c.params)}`);
    return out;
  } finally {
    await r.stop();
  }
}

describe(`criterion 3 ${ID.verbs} the send control names what Send will do, and sends it there`, () => {
  it(`${ID.verbs}: on a session's page the send control reads Steer before sending, and Send makes one session.note to that session and no box.say`, async () => {
    expect(await sessionSteer()).toEqual([]);
  }, 20 * MIN);

  it(`${ID.verbs}: on a project page a rule change reads "Draft change" and plain task words read "New project" before sending`, async () => {
    expect(await projectVerbs()).toEqual([]);
  }, 20 * MIN);

  it(`${ID.verbs} wrong program: a planted send control that reads Send everywhere fails, naming each verb it missed`, async () => {
    const out = [...(await sessionSteer('box-reads-send')), ...(await projectVerbs('box-reads-send'))].join('\n');
    expect(out).toMatch(/reads "Send" before sending, not "Steer <session>"/);
    expect(out).toMatch(/reads "Send" on its send control, not "Draft change"/);
    expect(out).toMatch(/reads "Send" on its send control, not "New project"/);
  }, 20 * MIN);
});
