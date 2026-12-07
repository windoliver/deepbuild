import { describe, expect, it } from 'vitest';
import { GAUGE, GEAR, PORT, feedValues, foldProgram, gaugePiece, gearManifest, type Plays } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, firstParted, lineOf, none, playMatch, portOf, readingsIn, sameHashes, sameLines, show, useBuilds, useChildren, useCleanup, useTemp,
  type MatchAsk, type Planted,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useCleanup();
useChildren();
const temp = useTemp();

const STEPS = 360;
const FEED = feedValues(STEPS, 12);
const TRIMS: Plays = { '1': [{ step: 50, control: 'trim', value: 0.5 }], '2': [{ step: 90, control: 'trim', value: -0.25 }] };
const ask = (planted?: Planted): MatchAsk => ({
  document: gaugePiece(), programs: [foldProgram()], steps: STEPS, plays: TRIMS, relay: { seed: 554 }, connect: [PORT], feeds: { [GAUGE]: FEED },
  install: { plugin: GEAR, manifest: gearManifest({ sources: [GAUGE] }) }, ...(planted ? { planted } : {}),
});
const takenOn = (p: Record<string, unknown>): unknown[] => (Array.isArray(p['in']) ? p['in'] : []);

describe(`${AC[3]} a port's readings in a match come in on player 2's copy alone`, () => {
  it(`${AC[3]} a port's readings arrive only on player 2's copy and reach player 1 as its entries at the same steps, with full-state hashes equal`, async () => {
    const m = await playMatch(builds.show(), temp(), 'AC3: the gauge for two', ask());
    const f: string[] = [];
    const [one, two] = m.copies as [typeof m.copies[0], typeof m.copies[0]];
    const p1 = portOf(one, PORT, 'AC3'); const p2 = portOf(two, PORT, 'AC3');
    expect(Array.isArray(p1['in']) && Array.isArray(p2['in']), `AC3: each copy's ports.${PORT}.in lists the readings its port took in: ${show(p1, 400)}`).toBe(true);
    if (takenOn(p1).length) f.push(`copy 1's port took in ${takenOn(p1).length} readings; only player 2's copy takes them`);
    if (takenOn(p2).length !== FEED.length) f.push(`copy 2's port took in ${takenOn(p2).length} readings, not the plug-in's ${FEED.length}`);
    const lines = m.copies.map((c) => readingsIn(c, GAUGE, 'AC3').map(lineOf));
    if (lines[1]!.length !== FEED.length) f.push(`copy 2 recorded ${lines[1]!.length} gauge readings, not ${FEED.length}`);
    for (const c of m.copies) for (const e of readingsIn(c, GAUGE, 'AC3')) if (e.player !== 2) f.push(`copy ${c.player} holds a gauge reading of player ${e.player} at step ${e.step}`);
    f.push(...sameLines(lines[0]!, lines[1]!, 'AC3: the gauge readings on copy 1 and copy 2'));
    f.push(...sameHashes(one, two, 'AC3: copy 1 and copy 2', STEPS - 20));
    none(f, 'AC3: the port\'s readings from player 2\'s copy alone');
  }, TIMEOUT);

  it(`${AC[3]} a planted port that takes readings on every copy makes the copies' hashes differ at the first reading and fails, naming the step`, async () => {
    const honest = await playMatch(builds.show(), temp(), 'AC3: the gauge for two, for its first reading', ask());
    const firstReading = Math.min(...readingsIn(honest.copies[1]!, GAUGE, 'AC3').map((e) => e.step));
    const m = await playMatch(builds.show(), temp(), 'AC3: the gauge for two, planted', ask('net_port_readings_every_copy'));
    const parted = firstParted([m.copies[0]!], [m.copies[1]!]);
    expect(parted, `AC3 planted: the copies' full-state hashes differ first at the first reading's step ${firstReading}`).toBe(firstReading);
    const named = m.copies.map((c) => c.raw['desync'] as { first_step?: unknown } | null | undefined);
    expect(named.some((d) => d?.first_step === firstReading), `AC3 planted: the match fails net.desync naming step ${firstReading}: ${show(named as unknown as null, 600)}`).toBe(true);
  }, TIMEOUT);
});
