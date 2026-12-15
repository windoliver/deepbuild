import { describe, expect, it } from 'vitest';
import { READINGS_LINE, WIND, feedValues, foldProgram, windPiece, type Plays } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, failsNaming, lineOf, none, playMatch, readingsIn, sameHashes, sameLines, show, useBuilds, useChildren, useCleanup, useTemp,
  type MatchAsk, type Planted,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useCleanup();
useChildren();
const temp = useTemp();

const STEPS = 360;
const FEED = feedValues(STEPS, 15);
const TRIMS: Plays = {
  '1': Array.from({ length: 12 }, (_, i) => ({ step: 25 * i + 3, control: 'trim', value: 0.25 * ((i % 5) - 2) })),
  '2': Array.from({ length: 12 }, (_, i) => ({ step: 25 * i + 14, control: 'trim', value: 0.25 * (((i * 3) % 5) - 2) })),
};
const ask = (planted?: Planted): MatchAsk => ({
  document: windPiece(), programs: [foldProgram()], steps: STEPS, plays: TRIMS, relay: { seed: 554 }, feeds: { [WIND]: FEED }, ...(planted ? { planted } : {}),
});

describe(`${AC[2]} readings in a match come from player 2's copy alone`, () => {
  it(`${AC[2]} only player 2's copy calls the source, every copy reads the same readings at the same steps with equal hashes, and the Join prompt shows the readings line`, async () => {
    const m = await playMatch(builds.show(), temp(), 'AC2: the sail race', ask());
    const f: string[] = [];
    expect(m.hubCalls, `AC2: the match reply carries the hub's call log (hub_calls); it holds ${Object.keys(m.reply).join(', ')}`).not.toBeNull();
    const calls = m.hubCalls!.filter((c) => c.source === WIND);
    if (!calls.length) f.push('the hub logged no call of the source wind');
    for (const c of calls) if (c.player !== 2 || c.outcome !== 'answered') f.push(`the hub logged a call of wind by player ${c.player} at step ${c.step}, ${c.outcome}`);
    const [one, two] = m.copies.map((c) => readingsIn(c, WIND, 'AC2').map(lineOf));
    if (two!.length !== FEED.length) f.push(`copy 2 recorded ${two!.length} wind readings, not the feed's ${FEED.length}`);
    for (const c of m.copies) for (const e of readingsIn(c, WIND, 'AC2')) if (e.player !== 2) f.push(`copy ${c.player} holds a wind reading of player ${e.player} at step ${e.step}`);
    f.push(...sameLines(one!, two!, 'AC2: the wind readings on copy 1 and copy 2'));
    f.push(...sameHashes(m.copies[0]!, m.copies[1]!, 'AC2: copy 1 and copy 2', STEPS - 20));
    const p = m.prompt;
    if (!p) f.push('the app shows no Join prompt for the piece');
    else {
      if (p.raw['readings'] !== READINGS_LINE) f.push(`the Join prompt's readings field is ${show(p.raw['readings'] ?? null)}, not ${READINGS_LINE}`);
      if (!p.text.includes(READINGS_LINE)) f.push(`the Join prompt's text doesn't say ${READINGS_LINE}: ${p.text}`);
    }
    none(f, 'AC2: readings from player 2 alone');
  }, TIMEOUT);

  it(`${AC[2]} a planted copy for player 1 that fetches too is refused at its first call, naming the copy`, async () => {
    const m = await playMatch(builds.show(), temp(), 'AC2: the sail race, planted', ask('net_copy1_fetches_too'));
    expect(m.hubCalls, `AC2 planted: the match reply carries the hub's call log; it holds ${Object.keys(m.reply).join(', ')}`).not.toBeNull();
    const ones = m.hubCalls!.filter((c) => c.player === 1 && c.source === WIND);
    expect(ones.length, 'AC2 planted: the planted copy for player 1 calls the source').toBeGreaterThan(0);
    const first = ones.reduce((a, b) => (b.step < a.step ? b : a));
    failsNaming([`${first.outcome}: ${first.why ?? ''}`], [/^refused: /, /\b(copy|player) 1\b/], 'AC2: the first call of the planted copy for player 1');
    const f = ones.filter((c) => c.outcome !== 'refused').map((c) => `the hub answered player 1's call at step ${c.step}`);
    for (const c of m.copies) for (const e of readingsIn(c, WIND, 'AC2 planted')) if (e.player !== 2) f.push(`copy ${c.player} recorded a wind reading of player ${e.player} at step ${e.step}`);
    none(f, 'AC2 planted: nothing player 1 fetched is answered or recorded');
  }, TIMEOUT);
});
