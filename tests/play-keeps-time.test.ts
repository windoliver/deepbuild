import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, Server, useFileTemp, useShow } from './acceptance/172/helpers.ts';
import { exportPage, inChrome } from './acceptance/6298/pages.ts';
import { PAGES, gears } from './acceptance/6298/program.ts';

const show = useShow([FULL]);
const temp = useFileTemp();
const HELD = [20, 41, 63, 87, 120] as const;
const BUSY_MS = 60;

const playedFrom = `(async () => {
  const player = document.querySelector('deep-player');
  const first = [];
  for (const held of ${JSON.stringify(HELD)}) {
    player.currentTime = held;
    const until = performance.now() + ${BUSY_MS};
    while (performance.now() < until);
    first.push(await new Promise((shown) => {
      player.addEventListener('timeupdate', () => { player.pause(); shown(player.currentTime); }, { once: true });
      player.play();
    }));
  }
  return first;
})()`;

describe('#6298 a page played after a seek goes on from the time it holds', () => {
  it('the first frame after Play is at or after the held time, so no logic step runs again', async () => {
    const { out } = exportPage(show(FULL), gears(PAGES.small), temp(), 'the page');
    const server = new Server();
    try {
      const first = await inChrome(async (chrome) => {
        const tab = await chrome.open(`${await server.start(out)}/index.html`);
        await tab.mustBeReady('the page', TIMEOUT);
        return tab.evaluate<number[]>(playedFrom, 120_000);
      });
      expect(first.length).toBe(HELD.length);
      first.forEach((t, k) => expect(t, `Play at ${HELD[k]} s`).toBeGreaterThanOrEqual(HELD[k]!));
    } finally { await server.stop(); }
  }, TIMEOUT);
});
