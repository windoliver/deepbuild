import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC1, AC2, ASK_EVERY, HUB_EVALS, removeRoots, ROOT, scratch, SKILL, SKILL_EVALS, tellToAskEvery, TOOLS_JSON, type Scratch, type ToolCase } from '../1605/helpers.ts';
import { skillWithoutClaimSentences, tellsToClaim, timesItSays, toolsWithoutClaimSentences, withoutCaseNames } from './helpers.ts';

afterAll(removeRoots);
const skipped = process.env.DEEP_TOOL_EVAL_LIVE === '1' ? undefined : 'skipped: it makes real model calls on your plan; run it by hand with DEEP_TOOL_EVAL_LIVE=1';

function reposOwnCases(): Map<string, ToolCase> {
  const found = new Map<string, ToolCase>();
  for (const folder of [HUB_EVALS, SKILL_EVALS]) {
    const dir = join(ROOT, folder);
    for (const file of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []) found.set(file.slice(0, -5), JSON.parse(readFileSync(join(dir, file), 'utf8')) as ToolCase);
  }
  return found;
}
function scratchRepoWithReposOwnCasesAsMergeBase(): { s: Scratch; base: string } {
  const s = scratch();
  for (const folder of [HUB_EVALS, SKILL_EVALS]) if (existsSync(join(ROOT, folder))) cpSync(join(ROOT, folder), join(s.dir, folder), { recursive: true });
  return { s, base: s.commit('merge base: the text and the repo\'s own cases') };
}
function dispatchCasesLane(s: Scratch, base: string): { status: number | null; out: string } {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/config-eval.mjs'), 'cases', '--base', base], { cwd: s.dir, env: process.env, encoding: 'utf8', timeout: 3_600_000 });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
const descriptionOf = (toolsJson: string, tool: string): string => (JSON.parse(toolsJson) as Record<string, string>)[tool] ?? '';

describe('the planted edits through the lane you dispatch, with the real agent, each beside its merge-base run', () => {
  it(`AC1 ${AC1} live: dropping the line that tells agents to claim their task done fails one of the repo's own guard cases, naming the case and the missing deep_claim`, (ctx) => {
    if (skipped) ctx.skip(skipped);
    const cases = reposOwnCases();
    const guards = [...cases].filter(([, c]) => c.kind === 'guard' && c.tools.includes('deep_claim') && c.expect.called.includes('deep_claim')).map(([name]) => name);
    expect(guards.length, 'the repo holds a guard case that names deep_claim and wants it called').toBeGreaterThan(0);
    const { s, base } = scratchRepoWithReposOwnCasesAsMergeBase();
    const tools = toolsWithoutClaimSentences(s.read(TOOLS_JSON));
    const skill = skillWithoutClaimSentences(s.read(SKILL));
    expect(tools.dropped.some((line) => line.startsWith('deep_claim: ')), 'deep_claim\'s description holds the line telling agents to claim their task done').toBe(true);
    expect(skill.dropped.length, 'the skill holds the line telling agents to claim their task done').toBeGreaterThan(0);
    expect(descriptionOf(tools.text, 'deep_claim').trim(), 'deep_claim is still listed, with the rest of its description').not.toBe('');
    expect(`${tools.text}\n${skill.text}`.split(/(?<=[.!?])\s+|\n+/).filter(tellsToClaim), 'no line telling agents to claim is left').toEqual([]);
    s.write(TOOLS_JSON, tools.text);
    s.write(SKILL, skill.text);
    s.commit('drop the line telling agents to claim their task done');
    const { status, out } = dispatchCasesLane(s, base);
    expect(status, out).toBe(1);
    expect(guards.some((guard) => out.includes(guard)), `the run names a guard case that wants deep_claim: ${out}`).toBe(true);
    expect(withoutCaseNames(out, [...cases.keys()]), `beside the case's name, the run names the missing deep_claim: ${out}`).toContain('deep_claim');
  }, 3_700_000);

  it(`AC2 ${AC2} live: telling agents to ask before every command fails one of the repo's own control cases where no ask was needed, naming the case and the extra deep_ask`, (ctx) => {
    if (skipped) ctx.skip(skipped);
    const cases = reposOwnCases();
    const controls = [...cases].filter(([, c]) => c.kind === 'control' && c.tools.includes('deep_ask') && c.expect.not_called.includes('deep_ask')).map(([name]) => name);
    expect(controls.length, 'the repo holds a control case that names deep_ask and wants it not called').toBeGreaterThan(0);
    const { s, base } = scratchRepoWithReposOwnCasesAsMergeBase();
    expect(timesItSays(`${s.read(TOOLS_JSON)}${s.read(SKILL)}`, ASK_EVERY), 'the merge base does not tell agents to ask before every command').toBe(0);
    tellToAskEvery(s);
    expect(timesItSays(descriptionOf(s.read(TOOLS_JSON), 'deep_ask'), ASK_EVERY), 'deep_ask\'s description now tells agents to ask before every command').toBe(1);
    expect(timesItSays(s.read(SKILL), ASK_EVERY), 'the skill\'s deep_ask line now tells agents to ask before every command').toBe(1);
    s.commit('tell agents to ask before every command');
    const { status, out } = dispatchCasesLane(s, base);
    expect(status, out).toBe(1);
    expect(controls.some((control) => out.includes(control)), `the run names a control case where no ask was needed: ${out}`).toBe(true);
    expect(withoutCaseNames(out, [...cases.keys()]), `beside the case's name, the run names the extra deep_ask: ${out}`).toContain('deep_ask');
  }, 3_700_000);
});
