import { afterEach, beforeAll, expect, it } from 'vitest';
import { askAt, blocked, buildLive, cleanup, filler, handleOf, makeHome, openWindow, runTag, shows, testHub, waitFor } from './helpers.ts';
import type { Event, Frame } from './helpers.ts';

const TAG = '#34.6ce4b9ff';
const SYNCED_THROUGH = 899;
const DROPPED = [900, 901, 902, 903, 904, 905];
const BEFORE_CUT = '01KB34RST0000000000000000B';
const AFTER_CUT = '01KB34RST0000000000000000C';

beforeAll(buildLive, 7_200_000);
afterEach(cleanup, 120_000);

const shownOf = (frame: Frame | undefined, asks: readonly Event[]): Event[] => asks.filter((ask) => shows(frame, ask));
const named = (asks: readonly Event[]): string => asks.map((ask) => `log_pos ${ask.log_pos} (${handleOf(ask)})`).join(', ') || 'none';

it(`${TAG} with the test VFS, a power cut drops the events at log_pos 900 to 905 after the app has shown them; the restarted hub's first frame carries a new start ID, and the app redoes its reads and no longer shows those events`, async () => {
  const home = makeHome();
  const log = Array.from({ length: SYNCED_THROUGH }, (_, i) => filler(i + 1));
  const hub = await testHub(home.socket, home.token, BEFORE_CUT, log);
  const window = await openWindow(home);
  if (!(await waitFor(() => hub.served().some((s) => s.method === 'stream.subscribe'), 30_000))) blocked('the app never opened a subscription on the test hub');
  const tag = runTag();
  const asks = DROPPED.map((log_pos) => askAt(log_pos, `Ask written at log_pos ${log_pos} and never synced: which header colour, ${tag}?`));
  for (const ask of asks) hub.append(ask);
  const allShown = await waitFor(() => window.frames().some((frame) => shownOf(frame, asks).length === asks.length), 30_000);
  if (!allShown) blocked(`before the power cut the app never showed all six asks at log_pos 900 to 905; it showed ${named(shownOf(window.frames().at(-1), asks))}: ${window.stderr().slice(-1200)}`);
  const servedBeforeCut = hub.served().length;
  await hub.cut(AFTER_CUT, SYNCED_THROUGH);
  const afterCut = () => hub.served().slice(servedBeforeCut);
  const reread = () => afterCut().find((s) => s.method === 'inbox.read');
  const settled = (): boolean => {
    const read = reread();
    const drawn = window.frames().filter((frame) => read !== undefined && frame.at >= read.at);
    return drawn.length > 0 && shownOf(drawn.at(-1), asks).length === 0;
  };
  await waitFor(settled, 60_000);
  const read = reread();
  const resumed = afterCut().find((s) => s.method === 'stream.subscribe');
  const judged = window.frames().filter((frame) => resumed === undefined || frame.at >= resumed.at).at(-1) ?? window.frames().at(-1);
  const still = shownOf(judged, asks);
  expect(
    { redidReads: read !== undefined, stillShown: still.map((ask) => ask.log_pos) },
    `${TAG} the app showed the asks at log_pos 900 to 905 under start ID ${BEFORE_CUT}; a power cut dropped them and the restarted hub's first frame carried the new start ID ${hub.start()}, its log ending at log_pos ${hub.head()}; the app ${read ? `redid its inbox read at log_pos ${read.log_pos}` : 'never redid its inbox read'}, ${resumed ? `subscribed after ${String(resumed.params.after ?? 'the current end')}` : 'never subscribed again'}, and its last frame (${judged ? `frame ${judged.frame} at log_pos ${judged.log_pos}` : 'none'}) still shows ${named(still)}`,
  ).toEqual({ redidReads: true, stillShown: [] });
}, 600_000);
