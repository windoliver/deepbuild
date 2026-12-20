import { availableParallelism, freemem } from 'node:os';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { onReferenceMac } from '../../../packages/checks/playtest/soak.ts';
import { RUNS, inconclusive, log, machine, platformerInput, playtest, shown, side, type Played } from './stage.ts';

const SPAN_S = 120;
const BUDGET_MS = 60_000;
const SHARE = 0.2;

const stepsPerSecond = (p: Played): number => Number(p.reply['steps']) / (p.wallMs / 1000);
const runPlays = (session: string): Played[] => log.filter((p) => p.session === session && p.call['bot'] !== undefined && Number(p.reply['steps']) > 0);
const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };

describe('the reference Mac plays twenty runs at the count the lease grants', () => {
  it('twenty runs of 120 s of play finish in under 60 s of wall time, each replica within 20% of one alone, recorded with the machine and the count granted', async () => {
    if (!onReferenceMac()) inconclusive(`this reading is the reference Mac's, and this machine is ${process.platform} ${spawnSync('uname', ['-m'], { encoding: 'utf8' }).stdout.trim()}`);
    const cores = availableParallelism();
    const freeMb = Math.floor(freemem() / 2 ** 20);
    const alone = await machine({ cores: 3, freeMb });
    await playtest(await side(alone, 'alone'), await platformerInput({ runs: 2, span: SPAN_S }));
    const loneRate = median(runPlays('alone').map(stepsPerSecond));
    const granted = await machine({ cores, freeMb });
    const input = await platformerInput({ runs: RUNS, span: SPAN_S });
    const s = await side(granted, 'granted');
    const started = performance.now();
    const r = await playtest(s, input);
    const wallMs = performance.now() - started;
    const rates = runPlays('granted').map(stepsPerSecond);
    const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim();
    const reading = { machine: model, cores, free_mb: freeMb, at_once: r['at_once'], bound: granted.bound, wall_ms: Math.round(wallMs), lone_steps_s: Math.round(loneRate), steps_s: rates.map(Math.round) };
    console.log(`#5877 reading: ${JSON.stringify(reading)}`);
    expect(r.testsRun, shown(r)).toBe(RUNS);
    expect(r['at_once'], shown(r)).toBe(granted.bound);
    expect(wallMs, JSON.stringify(reading)).toBeLessThan(BUDGET_MS); // deadline: the criterion's budget, twenty runs of 120 s under 60 s of wall time
    expect(rates.filter((x) => Math.abs(x - loneRate) > SHARE * loneRate), JSON.stringify(reading)).toEqual([]); // deadline: the criterion's budget, each replica's steps a second within 20% of one alone
  }, 1_800_000);
});
