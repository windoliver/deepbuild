import { describe, expect, it } from 'vitest';
import {
  ASKS, BOARD_PAGE, ID, MIN, SESSIONS, boardReplica, chromeProblems, choose, driveBinary, flat, regions, replacingNeedsYou, sessionAt,
  useCleanup, type Plant, type Snapshot,
} from './helpers.ts';

useCleanup();

const drawn = (s: Snapshot): string[] => flat(s.tree).map((n) => n.name ?? '').filter(Boolean);

async function boardProblems(...plants: Plant[]): Promise<string[]> {
  const r = await boardReplica(...plants);
  try {
    const out: string[] = [];
    const first = (await r.see()).snapshot;
    out.push(...chromeProblems(first, 'launched with the board plug-in on Needs you\'s first ask'));
    if (!drawn(first).includes('Installed board panel')) out.push(`the board plug-in's panel draws nowhere in the window: it reads ${JSON.stringify(drawn(first).slice(0, 12))}`);
    await r.open(sessionAt(SESSIONS.D.id));
    out.push(...chromeProblems((await r.see()).snapshot, 'on session D\'s page'));
    const missed = await choose(r, BOARD_PAGE, 'return');
    if (missed) out.push(missed);
    else {
      const page = (await r.see()).snapshot;
      out.push(...chromeProblems(page, `on the plug-in page "${BOARD_PAGE}"`));
      if (!drawn(page).includes('Board page: alpha')) out.push(`the plug-in page "${BOARD_PAGE}" draws no "Board page: alpha": the window reads ${JSON.stringify(drawn(page).slice(0, 12))}`);
    }
    return out;
  } finally {
    await r.stop();
  }
}

describe(`AC4 ${ID.chrome} Every top-level workflow uses View, Select, Answer and Type with zero tab or dock concepts exposed`, () => {
  it('AC4 with a plug-in installed the window is the list and one page, with no tab, on an ask, a session and the plug-in\'s page', async () => {
    expect(await boardProblems()).toEqual([]);
  }, 30 * MIN);

  it('AC4 a view registered with DockArea.register_panel in place of Needs you still draws its rows', async () => {
    const { drive, snapshot } = await replacingNeedsYou(await driveBinary());
    try {
      const out = chromeProblems(snapshot, 'with Needs you replaced by a registered view');
      const list = regions(snapshot)[0];
      const words = list ? drawn({ ...snapshot, tree: list }) : [];
      if (!words.includes('Asks for you')) out.push(`the view registered as "needs-you" draws nothing in the list: it reads ${JSON.stringify(words.slice(0, 12))}`);
      if (!Object.values(ASKS).some((ask) => words.includes(ask.question))) out.push(`the view registered as "needs-you" draws none of the open asks in the list: it reads ${JSON.stringify(words.slice(0, 12))}`);
      expect(out).toEqual([]);
    } finally {
      await drive.stop();
    }
  }, 30 * MIN);

  it('AC4 wrong program: a shell that draws a tab strip over the page (plant-tab-strip) fails, naming the tab', async () => {
    const failures = (await boardProblems('plant-tab-strip')).join('\n');
    expect(failures, 'the planted shell draws its dock\'s tabs').toMatch(/the window draws a tab(_list)? /);
  }, 30 * MIN);
});
