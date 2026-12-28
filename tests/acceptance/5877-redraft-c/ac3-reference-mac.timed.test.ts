import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { onReferenceMac } from '../../../packages/checks/playtest/soak.ts';
import { inconclusive, mazeInput, openStage, shown, type Played } from './helpers.ts';

const rate = (p: Played): number => p.steps / (p.ms / 1000);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('#5877 AC3 on the reference Mac twenty runs of 120 s finish in under 60 s at the count the lease grants', () => {
  it('twenty runs of 120 s of play take under 60 s of wall time, each replica\'s steps a second within 20% of one alone, the reading naming the machine and the count', async () => {
    if (!onReferenceMac()) inconclusive('the reading is the reference Mac\'s, and this is not one');
    const alone = await openStage('this machine');
    await alone.playtest(0, mazeInput(1));
    const aloneRate = mean(alone.plays.filter((p) => p.ok && p.steps > 0).map(rate));
    const stage = await openStage('this machine');
    const start = performance.now();
    const r = await stage.playtest(0, mazeInput());
    // deadline: the criterion's budget, twenty runs of 120 s in under 60 s of wall time on the reference Mac (drafted)
    const wallMs = performance.now() - start;
    const rates = stage.plays.filter((p) => p.ok && p.steps > 0).map(rate);
    const reading = { machine: spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim(), at_once: r.at_once, wall_ms: wallMs, alone_steps_per_s: aloneRate, steps_per_s: rates };
    const file = join(mkdtempSync(join(tmpdir(), 'dd5877c-reading-')), 'reading.json');
    writeFileSync(file, JSON.stringify(reading, null, 2));
    console.log(`#5877 AC3 reading at ${file}: ${JSON.stringify(reading)}`);
    expect(r.testsRun, `the twenty runs played: ${shown(r as never)}`).toBe(20);
    expect(r.at_once, 'the reading records the count the lease granted').toBeGreaterThan(0);
    // deadline: the criterion's budget, twenty runs of 120 s in under 60 s of wall time on the reference Mac (drafted)
    expect(wallMs, `twenty runs at ${String(r.at_once)} at once, the reading at ${file}`).toBeLessThan(60_000);
    for (const x of rates) {
      // deadline: the criterion's budget, each replica's steps a second within 20% of one replica alone
      expect(Math.abs(x - aloneRate) / aloneRate, `a replica's ${Math.round(x)} steps a second against ${Math.round(aloneRate)} alone`).toBeLessThanOrEqual(0.2);
    }
  }, 1_800_000);
});
