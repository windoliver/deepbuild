import { cpus, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { pieceOf } from '../556/helpers.ts';
import { AC, RUNS, SEED, TIMEOUT, logicBin, openStage, platformerInput, platformerPiece, playtestIn, prebuild, shown } from './stage.ts';

prebuild(() => { logicBin(); });

const SPAN_S = 120;
const WALL_MS = 60_000;
const SAME_RATE = 0.8;

describe(`${AC[3]} the reference Mac's reading of twenty runs`, () => {
  it(`${AC[3]} twenty runs of 120 s of play finish in under 60 s of wall time at the count the lease grants, each replica's steps a second within 20% of one alone`, async () => {
    if (process.platform !== 'darwin' || process.arch !== 'arm64') throw Error(`BLOCKED: the reading runs on the reference Mac (macOS arm64); this host is ${process.platform}/${process.arch}`);
    const s = await openStage(undefined);
    const aloneStart = performance.now();
    const alone = (await s.replicas['play']({ piece: pieceOf(platformerPiece()), seed: SEED, span: SPAN_S, track: [], values: [], frames: [] })) as Record<string, unknown>;
    const aloneRate = Number(alone['steps']) / ((performance.now() - aloneStart) / 1000);
    expect(alone['ok'], `one replica alone plays: ${JSON.stringify(alone).slice(0, 400)}`).toBe(true);
    const started = performance.now();
    const r = await playtestIn(await s.session('mac'), await platformerInput({ span: SPAN_S }));
    const wall = performance.now() - started;
    const rates = s.calls.filter((c) => c.bot && c.reply['ok'] === true && Number(c.reply['steps']) > 0).map((c) => Number(c.reply['steps']) / ((c.end - c.start) / 1000));
    console.log(`#5877 reading ${JSON.stringify({ machine: cpus()[0]?.model, cores: cpus().length, at_once: r.at_once, wall_ms: Math.round(wall), alone_steps_s: Math.round(aloneRate), steps_s: rates.map(Math.round), load: loadavg()[0] })}`);
    expect(typeof r.at_once, `the result names the count granted: ${shown(r)}`).toBe('number');
    expect(rates.length, 'twenty runs played').toBe(RUNS);
    expect(wall, `twenty runs finish in under 60 s at ${String(r.at_once)} at once`).toBeLessThan(WALL_MS);
    expect(rates.filter((x) => x < SAME_RATE * aloneRate), `each replica's steps a second within 20% of one alone (${Math.round(aloneRate)})`).toEqual([]);
  }, TIMEOUT);
});
