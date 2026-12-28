import { hostname } from 'node:os';
import { describe, expect, it } from 'vitest';
import { AC, RUNS, TIMEOUT, inconclusive, machineLease, openHub, playtestInput, runPlaytest, show, type PlayLog } from './helpers.ts';

const rate = (p: PlayLog): number => Number(p.reply['steps']) / ((p.ended - p.started) / 1000);
const stepped = (plays: PlayLog[]): PlayLog[] => plays.filter((p) => Number(p.reply['steps']) > 0);

describe(`${AC[3]} twenty runs on the reference Mac`, () => {
  it(`${AC[3]} on the reference Mac twenty runs of 120 s finish in under 60 s at the count granted, each replica within 20% of one alone, recorded with machine and count`, async () => {
    const soak = (await import('../../../packages/checks/playtest/soak.ts')) as { onReferenceMac(): boolean };
    if (!soak.onReferenceMac()) inconclusive(`this is ${process.platform}, not the reference Mac`);
    const kind = await machineLease({});
    const alone = await openHub({ kinds: [kind] });
    await runPlaytest(alone, playtestInput({ runs: 1 }));
    const one = Math.max(...stepped(alone.plays).map(rate));
    const hub = await openHub({ kinds: [kind] });
    const started = performance.now();
    const result = await runPlaytest(hub, playtestInput());
    const wall = (performance.now() - started) / 1000;
    const rates = stepped(hub.plays).map(rate);
    const reading = { machine: hostname(), granted: result['at_once'], bound: kind['cap'], runs: RUNS, wall_s: wall, alone_steps_s: one, slowest_steps_s: Math.min(...rates), fastest_steps_s: Math.max(...rates) };
    console.log(`#5877 reference Mac reading: ${JSON.stringify(reading)}`);
    expect(result['at_once'], `the count granted is the lease's: ${show(reading)}`).toBe(Math.min(RUNS, kind['cap']));
    expect(wall, `twenty runs of 120 s finish in under 60 s: ${show(reading)}`).toBeLessThan(60);
    expect(rates.filter((r) => r < one * 0.8 || r > one * 1.2), `the replicas whose steps a second lie outside 20% of one alone: ${show(reading)}`).toEqual([]);
  }, TIMEOUT);
});
