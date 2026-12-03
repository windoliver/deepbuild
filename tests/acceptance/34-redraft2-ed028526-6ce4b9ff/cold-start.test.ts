import { afterAll, describe, expect, it } from 'vitest';
import { AppReader, askAt, buildAppProbe, cleanup, makeHome, MINUTE, serveScriptedHub, type ScriptedAsk, type ScriptedHub } from './helpers.ts';

const hubs: ScriptedHub[] = [];
afterAll(async () => {
  for (const hub of hubs.splice(0)) await hub.close();
  await cleanup();
}, 5 * MINUTE);

describe('#34.ed028526 cold start: an ask appended between the inbox read and the subscribe reaches the app', () => {
  it('#34.ed028526 the app reads the inbox at log_pos 800, an ask is appended at 801 before its subscription opens, and the app subscribes after 800 and shows the ask', async () => {
    await buildAppProbe();
    const home = makeHome();
    let ask: ScriptedAsk | undefined;
    const hub = await serveScriptedHub(home, {
      readAt: 800,
      onFirstInboxRead: (h) => {
        ask = askAt(801, '34a0e8f2-5d1c-4b7e-9a63-ed0285260801');
        h.log.push(ask.event);
      },
    });
    hubs.push(hub);
    const app = AppReader.start(home);
    const subscribed = await app.shownFrom(0, (v) => v.start === hub.start && hub.subscribedAfter.length > 0, 2 * MINUTE);
    if (!subscribed) throw Error(`BLOCKED: the app never read the inbox and subscribed on the scripted hub: inbox reads at ${JSON.stringify(hub.inboxReads)}, subscribes after ${JSON.stringify(hub.subscribedAfter)}; it showed ${JSON.stringify(app.last())}; ${app.stderr().slice(-1500)}`);
    expect(hub.inboxReads[0], 'the app\'s inbox read reflected log_pos 800').toBe(800);
    expect(ask, 'the ask was appended at 801 when the app read the inbox').toBeDefined();
    expect(hub.appendedBeforeSubscribe, `the ask ${ask!.handle} at 801 was appended before the app's subscription opened`).toBe(true);
    const shown = await app.shownFrom(0, (v) => v.needs_you.includes(ask!.handle) && v.events.includes(801), MINUTE);
    const named = `${ask!.handle} ("${ask!.question}"), appended at log_pos 801 before the app subscribed`;
    expect(shown, `the app never showed the ask ${named}; it subscribed after ${hub.subscribedAfter.join(', ')} and showed ${JSON.stringify(app.last())}`).toBeDefined();
    expect(hub.subscribedAfter[0], `the app subscribed after ${hub.subscribedAfter[0]}, not after 800, the log_pos its inbox read reflected, so the ask ${named} reaches it only by luck`).toBe(800);
  }, 150 * MINUTE);
});
