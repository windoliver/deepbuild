import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, type TestContext } from 'vitest';
import { buildDeepHook, environmentProblem, judge, p95 } from '../304/helpers.ts';
import {
  AC10, FULL, REPO, UNASKED, begin, childEnv, cleanup, decision, enact, loadReading, makeWorld, must, run, shown, startHub, stopHub, tempDir,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const RUNS = 5;
const CALLS = 400;
const MATCH_LIMIT_MS = 2;
interface Task { id: string; command: string[]; initialReason?: string; changeReason?: string }
const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

async function buildNoop(): Promise<string> {
  const dir = tempDir();
  writeFileSync(join(dir, 'noop.rs'), 'fn main() {}\n');
  const binary = join(dir, 'noop');
  const r = await run('rustc', ['-C', 'opt-level=3', '-o', binary, join(dir, 'noop.rs')], { timeoutMs: 120_000 });
  must(r.code === 0, `BLOCKED: rustc builds the no-op floor: ${shown(r)}`);
  return binary;
}

describe(`${AC10} budgets on the reference Mac in the local preflight, compared with the merge base`, () => {
  it(`${AC10} the perf lane has a task naming #345, valid against the merge base's budgets, and it runs`, async () => {
    const { validateBudgets } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): void };
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks/budgets.json'), 'utf8')) as { tasks: Task[] };
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() }).trim();
    validateBudgets(current, JSON.parse(execFileSync('git', ['show', `${base}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', env: gitEnv() })));
    const task = current.tasks.find((t) => /#345\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    must(task !== undefined, `${AC10} benchmarks/budgets.json has a task whose reason names #345, timing the hook path with every entry drafted from your rule files installed`);
    const [cmd, ...args] = task!.command;
    const r = spawnSync(cmd === 'node' ? process.execPath : cmd!, args, { cwd: REPO, encoding: 'utf8', timeout: 600_000 });
    expect(r.status, `${AC10} ${task!.command.join(' ')} runs and exits 0: ${String(r.stderr).slice(-1500)}`).toBe(0);
  }, 900_000);

  it(`${AC10} with every entry drafted from your rule files installed, matching adds under ${MATCH_LIMIT_MS} ms at p95 to the hook path`, async (ctx: TestContext) => {
    const w = makeWorld(FULL);
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const drafted = Object.keys((await enact(w, AC10)).entries);
      must(drafted.length > 0, `${AC10} your rule files draft entries to install`);
      const [bin, noop] = await Promise.all([buildDeepHook({ release: true }), buildNoop()]);
      const bare = join(tempDir(), 'h');
      mkdirSync(join(bare, '.deepbuild'), { recursive: true, mode: 0o700 });
      writeFileSync(join(bare, '.deepbuild', 'rules.json'), '{"v":1,"entries":{}}\n');
      writeFileSync(join(bare, '.deepbuild', 'config.json'), `${JSON.stringify({ hub: { address: `unix:${hub.socket}` } })}\n`);
      const body = JSON.stringify({ session_id: s.id, transcript_path: s.transcript, cwd: w.repo, hook_event_name: 'PreToolUse', permission_mode: 'default', tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: 'toolu_dh345budget' });
      const envAll = childEnv(w.home);
      const envNone = childEnv(bare);
      const withAll = await run(bin, ['claude-code', 'PreToolUse'], { cwd: w.repo, env: envAll, input: body });
      const withNone = await run(bin, ['claude-code', 'PreToolUse'], { cwd: w.repo, env: envNone, input: body });
      must(decision(withAll) === 'allow' && decision(withNone) === 'allow', `BLOCKED: ${AC10} the timed call, ls, is allowed with every entry and with none: ${shown(withAll)} / ${shown(withNone)}`);
      const timed = (command: string, args: string[], env: NodeJS.ProcessEnv, input: string): number => {
        const t0 = performance.now();
        spawnSync(command, args, { cwd: w.repo, env, input, stdio: ['pipe', 'ignore', 'ignore'] });
        return performance.now() - t0;
      };
      const match: number[] = [];
      const overhead: number[] = [];
      for (let r = 0; r < RUNS; r++) {
        const t = { floor: [] as number[], all: [] as number[], none: [] as number[] };
        for (let i = 0; i < CALLS; i++) {
          t.floor.push(timed(noop, [], envAll, ''));
          t.all.push(timed(bin, ['claude-code', 'PreToolUse'], envAll, body));
          t.none.push(timed(bin, ['claude-code', 'PreToolUse'], envNone, body));
        }
        match.push(p95(t.all) - p95(t.none));
        overhead.push(p95(t.all) - p95(t.floor));
      }
      const reading = `${drafted.length} drafted entries beside the defaults; matching ${match.map((x) => x.toFixed(2)).join(', ')} ms p95 added against ${MATCH_LIMIT_MS}; the hook path over a native no-op ${overhead.map((x) => x.toFixed(2)).join(', ')} ms; ${loadReading()}`;
      console.log(`${AC10} readings: ${reading}`);
      const problem = environmentProblem();
      if (problem) {
        ctx.skip(`INCONCLUSIVE (reading only: ${problem}): ${reading}`);
        return;
      }
      judge(ctx, `${AC10} matching every drafted entry, p95 added to the hook path, ms`, match, MATCH_LIMIT_MS);
    } finally {
      await stopHub(hub);
    }
  }, 1_800_000);
});
