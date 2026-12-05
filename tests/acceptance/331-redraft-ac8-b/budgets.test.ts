import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';
import { benchmark, closeWorld, DOWN_LIMIT_MS, openWorld, REPO, round, ROUNDS, shown, TAG, UP_ADDED_LIMIT_MS, type Round } from './helpers.ts';

interface Task { id: string; command: string[]; initialReason?: string; changeReason?: string }

describe(`${TAG} Budgets, on the reference Mac in the local preflight, compared with the merge base: deep env up adds under 1 s beyond the repo's own start; teardown finishes in under 5 s`, () => {
  it(`${TAG} the perf lane holds a deep env up task and a deep env down task naming #331, valid against the merge base's budgets, and each runs`, async () => {
    const { validateBudgets } = await benchmark();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] };
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)));
    const naming331 = current.tasks.filter((t) => /#331\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    const upTask = naming331.find((t) => /\bup\b/.test(`${t.id} ${t.command.join(' ')}`));
    const downTask = naming331.find((t) => /\bdown\b/.test(`${t.id} ${t.command.join(' ')}`));
    expect(upTask, `a perf lane task naming #331 times deep env up; tasks naming #331: ${naming331.map((t) => t.id).join(', ') || 'none'}`).toBeDefined();
    expect(downTask, `a perf lane task naming #331 times deep env down; tasks naming #331: ${naming331.map((t) => t.id).join(', ') || 'none'}`).toBeDefined();
    for (const task of [upTask!, downTask!]) {
      const [cmd, ...args] = task.command;
      const r = spawnSync(cmd === 'node' ? process.execPath : cmd!, args, { cwd: REPO, encoding: 'utf8', timeout: 300_000 }); // deadline: one perf task run that hangs fails here instead of holding the lane
      expect(r.status, `${task.id}: ${task.command.join(' ')} exits 0: ${String(r.stderr).slice(-1500)}`).toBe(0);
      const report = String(r.stdout).trim().split('\n').pop() ?? '';
      expect(() => JSON.parse(report), `${task.id} prints its report as a JSON line: ${report}`).not.toThrow();
    }
  }, 900_000); // deadline: two perf task runs with their dev hubs

  it(`${TAG} on a reference Mac, deep env up adds under 1 s beyond the repo's own start and deep env down finishes in under 5 s, five runs each after a warm-up`, async (ctx: TestContext) => {
    const b = await benchmark();
    const w = await openWorld();
    const rounds: Round[] = [];
    try {
      await round(w, b);
      for (let i = 0; i < ROUNDS; i++) rounds.push(await round(w, b));
    } finally {
      await closeWorld(w);
    }
    const machine = b.fingerprint();
    const up = b.judgeLimit({ limit: UP_ADDED_LIMIT_MS, runs: rounds.map((r) => r.addedMs), fingerprint: machine, idle: rounds.map((r) => r.idleUp) });
    const down = b.judgeLimit({ limit: DOWN_LIMIT_MS, runs: rounds.map((r) => r.down.ms), fingerprint: machine, idle: rounds.map((r) => r.idleDown) });
    const text = `deep env up beyond the repo's own start (up ${rounds.map((r) => r.up.ms.toFixed(0)).join(', ')} ms; own start ${rounds.map((r) => r.bareMs.toFixed(0)).join(', ')} ms) ${shown(up)} | deep env down ${shown(down)} | machine ${JSON.stringify(machine)}`;
    console.log(`${TAG} ${text}`);
    expect(up.status, `FAIL ${text}`).not.toBe('FAIL');
    expect(down.status, `FAIL ${text}`).not.toBe('FAIL');
    if (up.status !== 'PASS' || down.status !== 'PASS') ctx.skip(`${up.status === 'PASS' ? down.status : up.status} ${text}`);
  }, 600_000); // deadline: six rounds of up, down and the repo's own start against one dev hub
});
