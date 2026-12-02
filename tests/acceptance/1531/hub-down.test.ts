import { afterAll, describe, expect, it } from 'vitest';
import { byId, cleanup, copyRecord, ID, loginService, MINUTE, openWorld, PLANT, quoteAll, Replica, said, SECOND, shows, stopHub, SURFACE, type World } from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

const ITEM = 'the login item';
let world: Promise<{ w: World; fixture: string }> | undefined;
const stoppedWithLoginItemOff = (): Promise<{ w: World; fixture: string }> => (world ??= (async () => {
  const w = await openWorld();
  const copy = await copyRecord(w);
  await stopHub(w);
  loginService(w, { loaded: true, allowed: false });
  return { w, fixture: copy.file };
})());

async function hubDownPage(plant?: string): Promise<string[]> {
  const { w, fixture } = await stoppedWithLoginItemOff();
  const r = await Replica.launch({ fixture, env: w.env, hub: 'stopped', ...(plant ? { plant } : {}) });
  await r.advance(5 * SECOND);
  const seen = await r.see();
  const failures: string[] = [];
  if (!shows(seen.nodes, SURFACE.words.hubDown)) failures.push(`the window doesn't say the hub isn't answering: it reads ${quoteAll(seen.nodes)}`);
  if (!shows(seen.nodes, SURFACE.words.loginItem)) failures.push(`${ITEM}: the hub-down page doesn't name it, switched off in the fixture's settings: it reads ${quoteAll(seen.nodes)}`);
  if (!byId(seen, SURFACE.hubDown.control)) failures.push(`${ITEM}: the hub-down page has no ${SURFACE.hubDown.control} button`);
  else {
    await r.press(SURFACE.hubDown.control);
    const opened = (await r.see()).opened;
    if (!opened.some((u) => SURFACE.urls.loginItems.test(u))) failures.push(`${ITEM}: the hub-down page's button didn't open the Login Items setting: the app opened ${said(opened)}`);
  }
  await r.stop();
  return failures;
}

let clean: Promise<string[]> | undefined;

describe(`#1531 AC8 ${ID.loginItem}`, () => {
  it(`${ID.loginItem} with the login item switched off in the fixture's settings, the hub-down page names it and its button opens that setting`, async () => {
    const failures = await (clean ??= hubDownPage());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.loginItem} a planted page that only offers Restart (${PLANT.hubDownRestartOnly}) fails, naming the item`, async () => {
    const before = await (clean ??= hubDownPage());
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const caught = (await hubDownPage(PLANT.hubDownRestartOnly)).filter((f) => f.startsWith(`${ITEM}:`));
    expect(caught, `the page that only offers Restart wasn't caught, naming ${ITEM}`).not.toEqual([]);
  }, 30 * MINUTE);
});
