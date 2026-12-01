import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, type TestContext } from 'vitest';
import {
  LIMIT_MS, buildDeepHook, buildNoop, childEnv, cleanup, decision, hook, hubWrittenHome, isObj, judge, makeHome, onlyAReading,
  p95, payload, shown, writeRules,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const RUNS = 5;
const CALLS = 300;
const OVERHEAD_LIMIT_MS = 10;

describe('#1893.99b71e47 the hook\'s time reading stays within its budget', () => {
  it('#1893.99b71e47 a forwarded PreToolUse that deep-hook reads through the tools and agents the hub wrote into rules.json stays within 10 ms at p95 over a native no-op', async (ctx: TestContext) => {
    const [bin, noop] = await Promise.all([buildDeepHook(true), buildNoop()]);
    const { h, hub, rules } = await hubWrittenHome();
    const tools = isObj(rules.tools) ? Object.keys(rules.tools) : [];
    const agents = isObj(rules.agents) ? Object.keys(rules.agents) : [];
    expect(tools.length > 0 && agents.length > 0, `the timed hook must read the tables from rules.json: the hub must write its tools and agents members there; it wrote tools ${JSON.stringify(rules.tools)} and agents ${JSON.stringify(rules.agents)}`).toBe(true);

    const bare = makeHome();
    writeRules(bare, Object.fromEntries(Object.entries(rules).filter(([key]) => key !== 'tools' && key !== 'agents')));
    writeFileSync(join(bare.root, 'config.json'), `${JSON.stringify({ hub: { address: `unix:${hub.socket}` } })}\n`);

    const body = payload(h, 'Read', { file_path: h.outside });
    const withTables = await hook(bin, h, 'claude-code', body);
    const withNone = await hook(bin, bare, 'claude-code', body);
    expect(decision(withTables), `the timed call, Read of ${h.outside}, must be answered and allowed with the tables: ${shown(withTables)}`).toBe('allow');
    expect(decision(withNone), `the timed call must be answered and allowed without the tables: ${shown(withNone)}`).toBe('allow');

    const input = JSON.stringify(body);
    const envTables = childEnv(h.home);
    const envNone = childEnv(bare.home);
    const timed = (command: string, args: string[], env: NodeJS.ProcessEnv, stdin: string): number => {
      const t0 = performance.now();
      spawnSync(command, args, { cwd: h.work, env, input: stdin, stdio: ['pipe', 'ignore', 'ignore'] });
      return performance.now() - t0;
    };
    const overhead: number[] = [];
    const added: number[] = [];
    for (let r = 0; r < RUNS; r++) {
      const floor: number[] = [];
      const tables: number[] = [];
      const none: number[] = [];
      for (let i = 0; i < CALLS; i++) {
        floor.push(timed(noop, [], envTables, ''));
        tables.push(timed(bin, ['claude-code', 'PreToolUse'], envTables, input));
        none.push(timed(bin, ['claude-code', 'PreToolUse'], envNone, input));
      }
      overhead.push(p95(tables) - p95(floor));
      added.push(p95(tables) - p95(none));
    }
    console.log(`#1893 p95 per run: the hook with the tables over a native no-op ${overhead.map((x) => x.toFixed(2)).join(', ')} ms; the tables against the same rules.json without them ${added.map((x) => x.toFixed(2)).join(', ')} ms`);
    const problem = onlyAReading();
    if (problem) {
      ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): over the no-op ${overhead.map((x) => x.toFixed(2)).join(', ')} ms`);
      return;
    }
    judge(ctx, '#1893 the hook reading its tables from rules.json, p95 over a native no-op, ms', overhead, OVERHEAD_LIMIT_MS);
  }, LIMIT_MS);
});
