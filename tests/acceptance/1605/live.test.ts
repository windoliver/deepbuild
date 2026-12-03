// The Proof, live: the issue's planted edits through the lane you dispatch, on the repo's own cases, with the real
// agent on your plan. It spends plan usage, so it runs only by hand:
//   DEEP_TOOL_EVAL_LIVE=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1605/live.test.ts
// Without DEEP_TOOL_EVAL_LIVE=1 both tests skip with the reason; neither ever passes by skipping.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC1, AC2, dropClaimLines, HUB_EVALS, removeRoots, ROOT, scratch, SKILL_EVALS, tellToAskEvery, type Scratch, type ToolCase } from './helpers.ts';

afterAll(removeRoots);
const skipped = process.env.DEEP_TOOL_EVAL_LIVE === '1' ? undefined : 'skipped: it makes real model calls on your plan; run it by hand with DEEP_TOOL_EVAL_LIVE=1';

/** The repo's own cases, by name, from both case folders. */
function ownCases(): Map<string, ToolCase> {
  const found = new Map<string, ToolCase>();
  for (const folder of [HUB_EVALS, SKILL_EVALS]) {
    const dir = join(ROOT, folder);
    for (const file of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []) found.set(file.slice(0, -5), JSON.parse(readFileSync(join(dir, file), 'utf8')) as ToolCase);
  }
  return found;
}
/** A scratch repo holding this checkout's text and its own cases, committed as the merge base. */
function withOwnCases(): { s: Scratch; base: string } {
  const s = scratch();
  for (const folder of [HUB_EVALS, SKILL_EVALS]) if (existsSync(join(ROOT, folder))) cpSync(join(ROOT, folder), join(s.dir, folder), { recursive: true });
  return { s, base: s.commit('base, with the repo\'s own cases') };
}
const dispatch = (s: Scratch, base: string) => {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/config-eval.mjs'), 'cases', '--base', base], { cwd: s.dir, env: process.env, encoding: 'utf8', timeout: 3_600_000 });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

describe('the planted edits through the lane, live', () => {
  it(`AC1 ${AC1} live: dropping the claim line fails one of the repo's own guard cases naming deep_claim`, (ctx) => {
    if (skipped) ctx.skip(skipped);
    const guards = [...ownCases()].filter(([, c]) => c.kind === 'guard' && c.tools.includes('deep_claim') && c.expect.called.includes('deep_claim')).map(([name]) => name);
    expect(guards.length, 'the repo holds a guard case wanting deep_claim').toBeGreaterThan(0);
    const { s, base } = withOwnCases();
    expect(dropClaimLines(s), 'the planted edit drops a line').toBeGreaterThan(0);
    s.commit('drop the claim line');
    const { status, out } = dispatch(s, base);
    expect(status, out).toBe(1);
    expect(guards.some((g) => out.includes(g)), `the run names a guard case wanting deep_claim: ${out}`).toBe(true);
    expect(out).toContain('deep_claim');
  }, 3_700_000);

  it(`AC2 ${AC2} live: telling agents to ask before every command fails one of the repo's own control cases naming deep_ask`, (ctx) => {
    if (skipped) ctx.skip(skipped);
    const controls = [...ownCases()].filter(([, c]) => c.kind === 'control' && c.expect.not_called.includes('deep_ask')).map(([name]) => name);
    expect(controls.length, 'the repo holds a control case where no ask is needed').toBeGreaterThan(0);
    const { s, base } = withOwnCases();
    tellToAskEvery(s);
    s.commit('ask before every command');
    const { status, out } = dispatch(s, base);
    expect(status, out).toBe(1);
    expect(controls.some((c) => out.includes(c)), `the run names a control case: ${out}`).toBe(true);
    expect(out).toContain('deep_ask');
  }, 3_700_000);
});
