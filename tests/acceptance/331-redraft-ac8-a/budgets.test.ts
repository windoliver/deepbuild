import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { answersHealth, bareStart, bench, cleanEnv, deepEnv, inconclusive, load, startHub, tempFolder, writeStack } from './helpers.ts';

const TAG = '#331.18b679cd';
const RUNS = 5;
const UP_LIMIT_MS = 1000;
const DOWN_LIMIT_MS = 5000;

describe(`${TAG} deep env up and teardown budgets on the reference Mac`, () => {
  it(`${TAG} deep env up adds under 1 s beyond the repo's own start of the same stack, and deep env down finishes in under 5 s, five runs after a warm-up on a reference Mac`, async () => {
    const dir = tempFolder();
    const home = join(dir, 'home');
    const env = cleanEnv(home);
    const app = writeStack(dir);
    const root = join(dir, 'hub');
    await startHub(root, env);
    const { judgeLimit, fingerprint, idleMark, idleSince } = await bench();
    const added: number[] = [];
    const downs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let round = 0; round <= RUNS; round++) {
      const mark = idleMark();
      const start = load();
      const up = await deepEnv('up', app, root, env);
      expect(up.out?.['status'], `round ${round}: deep env up is ready: ${JSON.stringify(up.out)} ${up.stderr.slice(0, 1000)}`).toBe('ready');
      expect(up.code, `round ${round}: deep env up exits 0`).toBe(0);
      const port = Number((up.out?.['ports'] as Record<string, unknown> | undefined)?.['web']);
      expect(Number.isInteger(port) && port > 0, `round ${round}: deep env up names the leased port web: ${JSON.stringify(up.out)}`).toBe(true);
      const down = await deepEnv('down', app, root, env);
      expect(down.code, `round ${round}: deep env down exits 0, leaving nothing: ${JSON.stringify(down.out)} ${down.stderr.slice(0, 1000)}`).toBe(0);
      expect(await answersHealth(port), `round ${round}: after deep env down nothing answers the health route on port ${port}`).toBe(false);
      const bare = await bareStart(app, port, env);
      if (round === 0) continue;
      added.push(up.ms - bare);
      downs.push(down.ms);
      loads.push({ start, end: load() });
      idle.push(idleSince(mark));
    }
    const machine = fingerprint();
    const upVerdict = judgeLimit({ limit: UP_LIMIT_MS, runs: added, fingerprint: machine, loads, idle });
    const downVerdict = judgeLimit({ limit: DOWN_LIMIT_MS, runs: downs, fingerprint: machine, loads, idle });
    console.log(`${TAG} deep env up beyond the repo's own start, ms per run: ${added.map((v) => v.toFixed(0)).join(', ')} → ${String(upVerdict['status'])}`);
    console.log(`${TAG} deep env down, ms per run: ${downs.map((v) => v.toFixed(0)).join(', ')} → ${String(downVerdict['status'])}`);
    expect(upVerdict['status'], `deep env up adds under ${UP_LIMIT_MS} ms beyond the repo's own start: ${JSON.stringify(upVerdict)}`).not.toBe('FAIL');
    expect(downVerdict['status'], `deep env down finishes in under ${DOWN_LIMIT_MS} ms: ${JSON.stringify(downVerdict)}`).not.toBe('FAIL');
    for (const verdict of [upVerdict, downVerdict]) if (verdict['status'] !== 'PASS') inconclusive(JSON.stringify(verdict));
  }, 900_000); // deadline: six rounds of up, down and a bare start, bounded
});
