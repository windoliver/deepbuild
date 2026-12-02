import { describe, expect, it } from 'vitest';
import { DOC, Pool, TIMEOUT, failuresOf, legalSpec, lockPlay, macOnly, openHub, putPiece, runCheck, shown, show, triple, type Obj } from '../1048/helpers.ts';
import { AC, RTS_PATH, TARGET_MM, strategyPiece, strategyPlay } from './programs.ts';

const ROW = [0, TARGET_MM[0], TARGET_MM[1]];

describe(`${AC[2]} a planted mapping that sends every order on primary fails rules.legal`, () => {
  it(`${AC[2]} under orders-on-primary the move order selects instead and rules.legal fails rules.listed_refused naming the row [0, 5000, 3000]`, async () => {
    macOnly();
    const pool = await Pool.open(1, { plant: 'orders-on-primary', entries: true, keep: [RTS_PATH.pos, RTS_PATH.selected] });
    const hub = await openHub(pool);
    const play = await lockPlay(strategyPlay());
    const piece = putPiece(DOC.map, strategyPiece());
    const named: Obj = { piece, play, bots: [{ legal: { pick: 'seeded', every: 1 } }], runs: 1, seed: 557, span: { steps: 10 }, goals: [{ name: 'moved', when: 'moved >= 1' }], piece_seed: 'run', frames: { every: 0 } };
    const r = await runCheck(hub, legalSpec({ playtest: 'REQ-557-legal', samples: 1, unlisted: 1, seed: 557 }, named));
    const ground = pool.log
      .filter((p) => p.piece === piece && p.reply['ok'] === true && Array.isArray(p.reply['entries']))
      .flatMap((p) => (p.reply['entries'] as Obj[]).filter((e) => e['writer'] === 'bot' && e['control'] === 'ground'));
    expect(ground.length, `the bot wrote the move order's entries on ground: ${show(pool.log.map((p) => p.call), 600)}`).toBeGreaterThan(0);
    expect(ground.filter((e) => e['value']?.['button'] !== 'primary').map((e) => e['value']), 'the planted mapping sends every order on primary').toEqual([]);
    expect(r.outcome, `rules.legal fails: ${shown(r)}`).toBe('failed');
    const refused = failuresOf(r, 'rules.listed_refused');
    expect(refused.length, `a failure starts rules.listed_refused: ${shown(r)}`).toBeGreaterThan(0);
    expect(triple(refused[0]!.message, 'row'), `it names the row [0, 5000, 3000]: ${refused[0]!.message}`).toEqual(ROW);
    expect((r.legal?.['listed_refused'] as Obj[] | undefined)?.some((u) => show(u['row']) === show(ROW)), `legal.listed_refused holds the row: ${show(r.legal as never, 600)}`).toBe(true);
  }, TIMEOUT);
});
