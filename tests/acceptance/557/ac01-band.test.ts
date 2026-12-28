import { describe, expect, it } from 'vitest';
import { DOC, Pool, TIMEOUT, failuresOf, lockPlay, macOnly, openHub, playtestSpec, putPiece, runCheck, shown, show, valuesOf, word, type Obj } from '../1048/helpers.ts';
import { AC, CRAWLER_PATH, EXIT, START, keyboardCrawlerPiece, keyboardCrawlerPlay } from './programs.ts';

const RUNS = 3;
const SPAN = 120;
const DESCENDER_BAND: Obj = { descender: { action: 'descend', every: 1 }, share: { exit: [0.9, 1] } };

describe(`${AC[1]} a planted bot that writes the first action for every row fails playtest.band`, () => {
  it(`${AC[1]} under bot-writes-first-action the descender only moves north and playtest.band names the descender and share 0`, async () => {
    macOnly();
    const pool = await Pool.open(1, { plant: 'bot-writes-first-action', entries: true, keep: [CRAWLER_PATH.cell, CRAWLER_PATH.won] });
    const hub = await openHub(pool);
    const play = await lockPlay(keyboardCrawlerPlay());
    const piece = putPiece(DOC.crawler, keyboardCrawlerPiece());
    const input = { piece, play, bots: [DESCENDER_BAND], runs: RUNS, seed: 557, span: { steps: SPAN }, goals: [{ name: 'exit', when: 'won >= 1' }, { name: 'placed', when: 'cell >= 0' }], piece_seed: 'run', frames: { every: 0 } };
    const r = await runCheck(hub, playtestSpec(input));
    const runs = pool.log.filter((p) => p.piece === piece && p.call['bot']?.['descender'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    expect(runs.length, `the replica played the descender's ${RUNS} runs: ${show(pool.log.map((p) => p.call), 600)}`).toBe(RUNS);
    for (const p of runs) {
      const keys = (p.reply['entries'] as Obj[]).filter((e) => e['writer'] === 'bot' && e['control'] === 'keys');
      expect(keys.length, 'the planted bot writes entries on keys').toBeGreaterThan(0);
      expect(keys.filter((e) => show(e['value']) !== show({ action: 0, repeat: 0 })), 'every entry is the first action, north, with repeat 0').toEqual([]);
      const cells = valuesOf(p.reply, CRAWLER_PATH.cell).map((c) => (c as number[]).slice(0, 2));
      const sideways = cells.slice(1).filter((c, k) => c[0] !== cells[k]![0] || c[1]! > cells[k]![1]!);
      expect(sideways, 'the hero only ever moves north').toEqual([]);
      expect(cells.some((c) => c[1]! < START[1]), 'the hero moves north').toBe(true);
      expect(cells.some((c) => c[0] === EXIT[0] && c[1] === EXIT[1]), 'the hero never stands on the exit').toBe(false);
    }
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const band = failuresOf(r, 'playtest.band', 'bot 0');
    expect(band.length, `a failure "bot 0" starts playtest.band: ${shown(r)}`).toBeGreaterThan(0);
    const said = band[0]!.message.slice('playtest.band'.length);
    for (const w of ['descender', 'exit', 'share 0']) expect(word(w).test(said), `it names ${w}: ${band[0]!.message}`).toBe(true);
    expect(said.includes('[0.9, 1]'), `it names the band [0.9, 1]: ${band[0]!.message}`).toBe(true);
  }, TIMEOUT);
});
