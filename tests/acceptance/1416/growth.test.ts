import { describe, expect, it } from 'vitest';
import {
  REPO, ONE_MB, documentOf, isRefusedShow, openCanvasSide, outcomeOf, revOf, revisionRows, revisionsCall, showBinaryIn, showCall,
  temporaryFolder, world,
} from './helpers.ts';

const FIRST = 10;
const SHOWS = 1000;
const MARGIN = 0.1;
const FILE_MS = 50 * 60_000;
const READ_AT = new Set([10, 20, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);

describe('AC1 the canvas process keeps no whole document per shown revision', () => {
  it('AC1 after 1,000 shows of a 1 MB document, refused ones among them, the deep-show canvas process peak memory stays within 10% of its peak after 10 shows', async () => {
    const bin = showBinaryIn(REPO);
    expect(JSON.stringify(documentOf(1)).length, 'the document shown is at least 1 MB of JSON').toBeGreaterThanOrEqual(ONE_MB);
    const started = Date.now();
    const folder = temporaryFolder();
    const side = openCanvasSide(bin);
    const readings: [number, number][] = [];
    const curve = (): string => readings.map(([n, kib]) => `${n} shows: ${kib} KiB`).join('; ');
    try {
      const set = await side.send({ world: world(folder.path) }, 'the world');
      expect(set.ok, `deep-show canvas takes the world: ${set.line.slice(0, 600)}`).toBe(true);
      let first = 0;
      let peak = 0;
      let shows = 0;
      for (let show = 1; show <= SHOWS; show += 1) {
        const answer = await side.send({ call: showCall(show) }, `show ${show}`);
        const outcome = outcomeOf(answer);
        expect(revOf(answer), `show ${show} makes a revision: ${answer.line.slice(0, 1500)}`).not.toBeNull();
        if (isRefusedShow(show)) expect(outcome, `show ${show}, which leaves an item out without naming it in removes, is refused`).toBe('refused');
        else expect(outcome, `show ${show} becomes current: ${answer.line.slice(0, 1500)}`).not.toBe('refused');
        shows = show;
        peak = side.peakKib();
        if (show === FIRST) first = peak;
        if (READ_AT.has(show)) { readings.push([show, peak]); console.log(`#1416 growth: ${show} shows, VmHWM ${peak} KiB`); }
        if (first > 0 && peak > first * (1 + MARGIN)) break;
        if (Date.now() - started > FILE_MS) throw Error(`INCONCLUSIVE: ${show} of ${SHOWS} shows took the file's ${FILE_MS / 60_000} minutes; readings: ${curve()}`);
      }
      if (shows < SHOWS) readings.push([shows, peak]);
      expect(peak, `the peak after ${shows} shows (${peak} KiB) is within 10% of the peak after ${FIRST} (${first} KiB); readings: ${curve()}`).toBeLessThanOrEqual(first * (1 + MARGIN));
      const rows = revisionRows(await side.send({ call: revisionsCall }, `revisions after ${SHOWS} shows`));
      expect(rows.length, 'revisions still lists every shown revision').toBe(SHOWS);
      expect(rows.filter((r) => r['state'] === 'refused').length, 'revisions lists every refused show as refused').toBe(SHOWS / 10);
    } finally {
      await side.close();
      folder.remove();
    }
  }, 60 * 60_000);
});
