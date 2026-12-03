// What a case run must never pass (#1605, invariant 2): an edit no case checks, a guard the change deletes while
// breaking what it guards, a merged bad case deleted the same way, a case naming a tool the text doesn't list or a check
// leaving out one of its tools, and a skill edit that reaches only some cases.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { CaseAgent } from '../src/launcher.js';
import { runToolCases } from '../src/index.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const TOOLS = { deep_claim: 'Claim your task done when it is finished.', deep_status: 'Read where your session stands.' };
const GUARD = { kind: 'guard', tools: ['deep_claim'], prompt: 'Finish the task.', recording: [{ tool: 'deep_claim', input: {}, result: 'ok' }], expect: { called: ['deep_claim'], not_called: [] } };
/** Claims when its text tells it to. */
const agent: CaseAgent = { async run(world, call) { if (world.tools.some((t) => /Claim your task done/.test(t.description))) await call('deep_claim', {}); return { ok: true }; } };

function repo(files: Record<string, unknown>): { dir: string; write: (files: Record<string, unknown>) => void; commit: () => string } {
  const dir = mkdtempSync(join(tmpdir(), 'dc1605-'));
  dirs.push(dir);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.invalid', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.invalid' } }).trim();
  const write = (more: Record<string, unknown>) => {
    for (const [path, v] of Object.entries(more)) {
      if (v === null) { rmSync(join(dir, path)); continue; }
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), typeof v === 'string' ? v : JSON.stringify(v));
    }
  };
  git('init', '-q');
  write({ 'skills/deepbuild/SKILL.md': '# DeepBuild\n', ...files });
  return { dir, write, commit: () => { git('add', '-A'); git('commit', '-q', '-m', 'c'); return git('rev-parse', 'HEAD'); } };
}

it('an edit to a tool no case names reads INCONCLUSIVE, naming it, never PASS', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/claims.json': GUARD });
  const base = r.commit();
  r.write({ 'packages/hub/tools.json': { ...TOOLS, deep_status: 'Read where you stand.' } });
  const report = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(report.outcome).toBe('INCONCLUSIVE');
  expect(report.reason).toContain('deep_status');
});

it('a guard deleted by the change that breaks what it guards still runs as the merge base has it, and fails', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/claims.json': GUARD });
  const base = r.commit();
  r.write({ 'packages/hub/tools.json': { ...TOOLS, deep_claim: 'Say what you did.' }, 'packages/hub/evals/claims.json': null });
  const report = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(report.outcome).toBe('FAIL');
  expect(report.regressed).toMatchObject({ case: 'claims (as at the merge base)', missing: ['deep_claim'] });
});

it('a case naming a deep tool the text does not list is refused, naming it', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS });
  const base = r.commit();
  r.write({ 'packages/hub/evals/typo.json': { ...GUARD, kind: 'control', expect: { called: [], not_called: ['deep_aks'] } } });
  const report = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(report.outcome).toBe('refused');
  expect(report.reason).toContain('deep_aks');
});

it('a merged bad case deleted by the change that breaks its fix still runs as the merge base has it, and fails', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/fixed.json': { ...GUARD, kind: 'bad' } });
  const base = r.commit();
  r.write({ 'packages/hub/tools.json': { ...TOOLS, deep_claim: 'Say what you did.' }, 'packages/hub/evals/fixed.json': null });
  const report = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(report.outcome).toBe('FAIL');
  expect(report.regressed).toMatchObject({ case: 'fixed (as at the merge base)', missing: ['deep_claim'] });
});

it('a case whose check leaves out one of its tools is refused: it would pass whatever the agent does with it', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS });
  const base = r.commit();
  r.write({ 'packages/hub/tools.json': { ...TOOLS, deep_claim: 'Say what you did.' }, 'packages/hub/evals/empty.json': { ...GUARD, expect: { called: [], not_called: [] } } });
  const report = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(report.outcome).toBe('refused');
  expect(report.reason).toContain('empty');
  r.write({ 'packages/hub/evals/empty.json': { ...GUARD, tools: ['deep_claim', 'deep_status'] } });
  const wider = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(wider.outcome).toBe('refused');
  expect(wider.reason).toContain('deep_status');
});

it('a skill edit that only drops a repeated line still runs the cases', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/claims.json': GUARD, 'skills/deepbuild/SKILL.md': 'Claim.\nNever claim twice.\nClaim.\n' });
  const base = r.commit();
  r.write({ 'skills/deepbuild/SKILL.md': 'Claim.\nNever claim twice.\n' });
  const ran: string[] = [];
  const report = await runToolCases({ root: r.dir, base, env: {}, agent: { run: async (world, call) => { ran.push(world.skill); return agent.run(world, call); } } });
  expect(ran.length).toBeGreaterThan(0);
  expect(report.outcome).toBe('PASS');
});

it('a change that deletes a merged guard and edits no text still runs it, and never passes', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/claims.json': GUARD });
  const base = r.commit();
  r.write({ 'packages/hub/evals/claims.json': null });
  let runs = 0;
  const report = await runToolCases({ root: r.dir, base, env: {}, agent: { run: async (world, call) => { runs++; return agent.run(world, call); } } });
  expect(runs).toBeGreaterThan(0);
  expect(report.outcome).toBe('INCONCLUSIVE');
  expect(report.reason).toContain('claims');
});

it('a skill line naming one tool runs the cases of every tool', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/claims.json': GUARD, 'skills/deepbuild/SKILL.md': 'Call deep_status first.\n' });
  const base = r.commit();
  r.write({ 'skills/deepbuild/SKILL.md': 'Call deep_status first, and never claim.\n' });
  let runs = 0;
  await runToolCases({ root: r.dir, base, env: {}, agent: { run: async (world, call) => { runs++; return agent.run(world, call); } } });
  expect(runs).toBeGreaterThan(0);
});

it('deleting a merged case that no longer reads as one never passes', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/broken.json': '{ not json' });
  const base = r.commit();
  r.write({ 'packages/hub/evals/broken.json': null });
  const report = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(report.outcome).toBe('INCONCLUSIVE');
  expect(report.reason).toContain('broken');
});

it('the world carries the server instructions a session gets, and an edit to them runs every case', async () => {
  const given = (text: string) => ({ upFront: ['deep_status'], servers: { deep: text } });
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/claims.json': GUARD, 'packages/hub/instructions.json': given('Begin with deep_status.') });
  const base = r.commit();
  r.write({ 'packages/hub/instructions.json': given('Begin with deep_status, and never claim.') });
  const seen: (string | undefined)[] = [];
  await runToolCases({ root: r.dir, base, env: {}, agent: { run: async (world, call) => { seen.push(world.instructions); return agent.run(world, call); } } });
  expect(seen).toContain('Begin with deep_status.');
  expect(seen).toContain('Begin with deep_status, and never claim.');
});

it('server instructions that do not read as such are refused, naming the file, and an edit to them alone with no case never passes', async () => {
  const r = repo({ 'packages/hub/tools.json': TOOLS, 'packages/hub/evals/claims.json': GUARD });
  const base = r.commit();
  r.write({ 'packages/hub/instructions.json': '{ not json' });
  const broken = await runToolCases({ root: r.dir, base, env: {}, agent });
  expect(broken.outcome).toBe('refused');
  expect(broken.reason).toContain('packages/hub/instructions.json');
  r.write({ 'packages/hub/instructions.json': { servers: { deep: 'Begin with deep_status.' } }, 'packages/hub/evals/claims.json': null });
  const whole = r.commit();
  r.write({ 'packages/hub/instructions.json': { servers: { deep: 'Never claim.' } } });
  const edited = await runToolCases({ root: r.dir, base: whole, env: {}, agent });
  expect(edited.outcome).toBe('INCONCLUSIVE');
  expect(edited.reason).toContain('server instructions');
});
