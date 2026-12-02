import { afterAll, describe, expect, it } from 'vitest';
import { AC1, appBinary, BUILD_MS, hubCheck, hubNeeds, NAMED, removeTemps, shown } from './helpers.ts';

afterAll(removeTemps);

const ANSWERS = ['ask.answer', 'ask.confirm', 'device.pair'];

describe(`${AC1} a hub that lists every method but device.pair`, () => {
  it(`${AC1} a planted hub whose hello lists every method but device.pair makes the app show the one screen naming the hub as older, and the app sends no answer`, async () => {
    const app = await appBinary();
    const { needs, ran: printed } = await hubNeeds(app);
    if (!needs) expect.fail(`${AC1} deep-app --hub-needs must print the app's contract and the methods it calls as one JSON line and exit 0: ${shown(printed)}`);
    const every = [...new Set([...needs.features, ...NAMED])];
    const hello = { contract: needs.contract, features: every.filter((m) => m !== 'device.pair') };
    const { ran, hub } = await hubCheck(app, hello);
    const lines = ran.stdout.trim().split('\n').map((l) => l.trim()).filter(Boolean);
    const called = hub.calls();
    const said = `${shown(ran)}\nthe app called: ${JSON.stringify(called)}\nthe hub's hello listed: ${JSON.stringify(hello.features)}`;
    expect(ran.stdout.includes('device.pair') && lines.every((l) => !/^hub ok/i.test(l)), `${AC1} the hub's hello lacks device.pair, so deep-app --hub-check must show the one screen naming the hub as older and the missing method device.pair, not hub ok\n${said}`).toBe(true);
    expect(ran.code === 0 && !ran.timedOut, `${AC1} deep-app --hub-check must show the screen and exit 0 within 120 s\n${said}`).toBe(true);
    const naming = lines.filter((l) => /\bhub\b.*\bolder\b/i.test(l));
    expect(naming.length, `${AC1} exactly one line of the screen names the hub as older\n${said}`).toBe(1);
    expect(lines.at(-1) ?? '', `${AC1} the screen's last line is the one step that fixes the older hub\n${said}`).toMatch(/\b(update|upgrade|install|reinstall|restart)\b/i);
    expect(called.filter((m) => ANSWERS.includes(m)), `${AC1} the app sends no answer to a hub without device.pair: no ask.answer, ask.confirm or device.pair call\n${said}`).toEqual([]);
    expect(called.filter((m) => !hello.features.includes(m)), `${AC1} the app calls nothing the hub's hello doesn't list\n${said}`).toEqual([]);
    const covered = await hubCheck(app, { contract: needs.contract, features: every });
    expect(/^hub ok/.test(covered.ran.stdout.trim()) && covered.ran.code === 0, `${AC1} the control: a hub whose hello lists every method, device.pair too, gets hub ok, so the screen above is for device.pair alone\n${shown(covered.ran)}`).toBe(true);
  }, BUILD_MS + 600_000);
});
