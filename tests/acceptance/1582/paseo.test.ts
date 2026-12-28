import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AC, AUTHORITY, CHANNELS, CHOICE, MINUTE, PINNED_PASEO, answersOf, cameWithin, cleanup, freePort, given, hubItem, inboxRow, install, ofKind, openInNeedsYou, paseoWorld, plantedPackage, say, viewOnlyFailure, waitFor, waitMinutes, world, type Item,
} from './world.ts';

afterEach(cleanup, 120_000);

const inApp = async (app: { latest(thread: string): Item | undefined }, ask: string, what: string): Promise<Item | undefined> =>
  waitFor(() => app.latest(ask), MINUTE, `${ask} in paseo's app (${what})`).catch(() => undefined);

describe(`${AC[2]} An authority ask there has no answer control and names the trusted path. A planted channel that marks it answerable fails, naming the ask`, () => {
  it(`${AC[2]} the hub hands the paseo channel an authority ask view only, with no options, its summary naming where to answer`, async () => {
    const w = await world({ channels: [], extra: { paseo: { api: `http://127.0.0.1:${await freePort()}` } }, seed: [AUTHORITY] });
    await install(w, join(CHANNELS, 'paseo'));
    const ask = w.asks[0]!;
    const item = await hubItem(w, 'paseo', ask);
    expect(viewOnlyFailure(item, ask), `${ask} as the hub handed it to the paseo channel: ${JSON.stringify(item)}; the hub's log ends ${w.hub.proc.stderr().slice(-600)}`).toBeUndefined();
  });

  it(`${AC[2]} on the pinned paseo, the authority ask shows in paseo's app with no answer control, names the trusted path, and an answer there is not taken`, async () => {
    const { w, app, ask } = await paseoWorld({ seed: [AUTHORITY] });
    const item = await inApp(app, ask, 'needs_you.items');
    expect(viewOnlyFailure(item, ask), `${ask} as paseo's app shows it: ${JSON.stringify(item)}`).toBeUndefined();
    const reply = await app.answer(ask, 'approve', item!.revision);
    expect(reply.taken, `needs_you.answer on the authority ask ${ask} is not taken: ${JSON.stringify(reply)}`).toBe(false);
    expect(String(reply.reason ?? ''), 'the refusal says why').not.toBe('');
    const late = await cameWithin(5000, async () => (await answersOf(w, ask))[0], `an answer to the authority ask ${ask}`);
    expect(late, `the authority ask ${ask} stays unanswered`).toBeUndefined();
    expect(openInNeedsYou(await inboxRow(w, ask)), `${ask} is still open in Needs you`).toBe(true);
  });

  it(`${AC[2]} a planted paseo channel that registers as a device puts the authority ask in paseo's app with answer controls, and the check fails naming the ask`, async () => {
    const { app, ask } = await paseoWorld({ seed: [AUTHORITY], channel: plantedPackage('device-paseo') });
    const item = await inApp(app, ask, 'the planted channel');
    expect(item, `the planted channel's item for ${ask} reached paseo's app`).toBeDefined();
    const failure = viewOnlyFailure(item, ask);
    expect(failure, `the view-only check fails on the planted channel's item ${JSON.stringify(item)}`).toBeDefined();
    expect(failure, 'the failure names the ask').toContain(ask);
  });
});

describe(`${AC[1]} On the pinned paseo and a real phone, an open ask shows in paseo's app, and a choice answered there reaches the session once`, () => {
  it(`${AC[1]} on the pinned paseo, an open choice shows in paseo's app with its options, and the choice answered there through needs_you.answer is taken once`, async () => {
    const { w, app, ask } = await paseoWorld({ seed: [CHOICE], link: true });
    const item = await inApp(app, ask, 'needs_you.items');
    expect(item?.answerable, `${ask} is answerable in paseo's app: ${JSON.stringify(item)}`).toBe('answer');
    expect(item!.options.map((o) => o.id), 'its options are the choice\'s').toEqual(CHOICE.options!.map((o) => o.id));
    const first = await app.answer(ask, 'files', item!.revision);
    expect(first, `the answer is taken: ${JSON.stringify(first)}`).toEqual({ taken: true });
    const answered = await waitFor(async () => (await answersOf(w, ask))[0], MINUTE, `ask.answered for ${ask}`).catch(() => undefined);
    expect(answered, `the choice answered in paseo's app reached the record as ${ask}'s answer`).toBeDefined();
    const again = await app.answer(ask, 'files', item!.revision);
    expect(again.taken, `a second answer to ${ask} is not taken: ${JSON.stringify(again)}`).toBe(false);
    const second = await cameWithin(5000, async () => (await answersOf(w, ask))[1], `a second answer to ${ask}`);
    expect(second, `${ask} is answered once`).toBeUndefined();
    const viaPaseo = (await ofKind(w, 'channel.answered', ask)).filter((e) => e.data.channel === 'paseo');
    expect(viaPaseo.map((e) => [e.data.answer, e.data.proof]), 'one answer through the paseo channel, by the linked account').toEqual([['files', 'account_link']]);
  });

  it(`${AC[1]} on paseo ${PINNED_PASEO} and a real phone paired to it, the open ask shows in the phone's app and a choice answered there reaches the session once`, async () => {
    if (given.phone !== '1') throw Error('BLOCKED: the phone half needs a person with paseo\'s app on a real phone: set DEEP_PASEO_PHONE=1 with DEEP_PASEO_CLI and pair the phone when the test prints the pairing link (README, Live runs)');
    const { w, daemon, ask } = await paseoWorld({ seed: [CHOICE], link: true, relay: true });
    const pair = await daemon.cli(['daemon', 'pair', '--relay']);
    say(`pair your phone's paseo app with this daemon:\n${pair.out}`);
    say(`then open DeepBuild's Needs you in the app and answer "${CHOICE.question}" with Plain files, once. Waiting ${waitMinutes(given.phoneWait, 15) / MINUTE} minutes.`);
    const answered = await waitFor(async () => (await answersOf(w, ask))[0], waitMinutes(given.phoneWait, 15), `your answer to ${ask} from the phone`).catch(() => undefined);
    expect(answered, `the choice answered on the phone reached the record as ${ask}'s answer`).toBeDefined();
    const second = await cameWithin(10_000, async () => (await answersOf(w, ask))[1], `a second answer to ${ask}`);
    expect(second, `${ask} is answered once`).toBeUndefined();
    expect((await ofKind(w, 'channel.answered', ask)).filter((e) => e.data.channel === 'paseo').map((e) => e.data.proof), 'one answer through the paseo channel, by the linked account').toEqual(['account_link']);
  }, 3_600_000);
});
