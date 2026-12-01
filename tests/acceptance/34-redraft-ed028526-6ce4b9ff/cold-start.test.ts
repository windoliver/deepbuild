import { afterEach, beforeAll, expect, it } from 'vitest';
import { askAt, blocked, buildLive, cleanup, filler, handleOf, makeHome, openWindow, questionOf, runTag, shows, testHub, waitFor } from './helpers.ts';

const TAG = '#34.ed028526';
const READ_AT = 800;
const ASK_AT = 801;

beforeAll(buildLive, 7_200_000);
afterEach(cleanup, 120_000);

it(`${TAG} cold start: the app reads the inbox at log_pos 800, an ask appended at 801 before its subscription opens, and the app subscribes after 800 and shows the ask`, async () => {
  const home = makeHome();
  const log = Array.from({ length: READ_AT }, (_, i) => filler(i + 1));
  const hub = await testHub(home.socket, home.token, '01KB34RST0000000000000000A', log);
  const ask = askAt(ASK_AT, `Cold start ask appended at log_pos ${ASK_AT}: which header colour, ${runTag()}?`);
  hub.beforeFirstSubscribe(() => hub.append(ask));
  const window = await openWindow(home);
  const read = hub.served().find((s) => s.method === 'inbox.read');
  if (!read || read.log_pos !== READ_AT) blocked(`the app's first inbox read was answered at log_pos ${read?.log_pos ?? 'none'}, not ${READ_AT}: ${JSON.stringify(hub.served().map((s) => s.method))}`);
  const subscribe = hub.served().find((s) => s.method === 'stream.subscribe');
  if (!subscribe) blocked('the app never opened a subscription on the test hub');
  await waitFor(() => window.frames().some((frame) => shows(frame, ask)), 30_000);
  const shownIn = window.frames().find((frame) => shows(frame, ask));
  const asked = subscribe?.params.after ?? 'the stream\'s current end (no after)';
  expect(
    { subscribedAfter: subscribe?.params.after, shown: shownIn !== undefined },
    `${TAG} the app read the inbox at log_pos ${READ_AT}; the ask ${handleOf(ask)} ("${questionOf(ask)}") was appended at log_pos ${ASK_AT} before its subscription opened; it subscribed after ${String(asked)} and ${shownIn ? `showed the ask at frame ${shownIn.frame}` : `never showed the ask ${handleOf(ask)} in ${window.frames().length} frames of Needs you`}`,
  ).toEqual({ subscribedAfter: READ_AT, shown: true });
}, 600_000);
