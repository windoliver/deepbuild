// #29, whose checks count (README): an approved check whose read files, or the package script, Makefile or justfile
// target it runs, the claim's diff changed counts for that claim as the agent's own check: it can send the claim back,
// never pass it. Written blind at c48d119468 from the issue, the design and the base commit.
//
// Surface: `ownChanges` and `claimVerdict` from `@deepbuild/gate`'s public entry, chained as the hub's production
// caller chains them (packages/hub/src/gate-runner.ts, GateRunner.verdictOf and GateRunner.ownChanged): the files the
// claim changed that are the check's own, by what its last run on the snapshot read; a check with any is passed to the
// verdict with `source: 'own'`, else with its locked source (`definition`). The claim's changes are read from a real
// git repository as the hub's changesOf reads them (`git diff --name-only --no-renames <base>`, and whether
// package.json's scripts changed).

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { claimVerdict, ownChanges, type RecordedRun } from '../../../packages/gate/src/index.ts';
import { commitFiles, git, makeRepo } from '../29/helpers.ts';

const AC21 = '#29.984b5b39';
const AC22 = '#29.9e49e316';

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const REQ = 'req:01K74G0A1B2C3D4E5F6G7H8J9K#R1';

// ---- The sample repository: a cart whose total the approved check `npm test` (vitest) checks.
const PACKAGE = (scripts: Record<string, string>, version = '1.0.0'): string => `${JSON.stringify({ name: 'shop', version, scripts }, null, 2)}\n`;
const BASE_FILES: Record<string, string> = {
  'package.json': PACKAGE({ test: 'vitest run' }),
  'src/cart.ts': 'export const total = (items: number[]): number => items.reduce((a, b) => a + b, 0);\n',
  'test/cart.test.ts': "import { expect, it } from 'vitest';\nimport { total } from '../src/cart';\nit('cart total', () => {\n  expect(total([9, 9.01])).toBe(18.01);\n  expect(String(total([1]))).toMatchSnapshot();\n});\n",
  'test/__snapshots__/cart.snap': '// Vitest Snapshot v1\n\nexports[`cart total 1`] = `"1"`;\n',
  Makefile: 'build:\n\tnpx tsc -p .\n\ntest:\n\tnpx vitest run\n',
  justfile: 'build:\n    npx tsc -p .\n\ntest:\n    npx vitest run\n',
};
/** The fix the claim makes: the cart total rounds to cents. */
const FIXED_CART = 'export const total = (items: number[]): number => Math.round(items.reduce((a, b) => a + b, 0) * 100) / 100;\n';
/** The assertion edited so it can't fail: what the check reads as its expectation. */
const WEAKENED_TEST = BASE_FILES['test/cart.test.ts']!.replace('toBe(18.01)', 'toBeGreaterThan(0)');

/** The files each approved check's run records as read on the claim's snapshot (its runner's record). */
const SOURCES = ['src/cart.ts', 'test/cart.test.ts', 'test/__snapshots__/cart.snap'];
const READS = {
  'npm test': ['package.json', ...SOURCES],
  'make test': ['Makefile', 'package.json', ...SOURCES],
  'just test': ['justfile', 'package.json', ...SOURCES],
} as const;
type Command = keyof typeof READS;

interface Changes { changed: string[]; configs: Map<string, string>; scripts: boolean }
/** A claim's diff against its merge base, read from a real repository as the hub reads it. */
function claimOn(edits: Record<string, string>): { changes: Changes; commit: string } {
  const repo = makeRepo(BASE_FILES);
  const commit = commitFiles(repo.dir, edits, 'claim');
  const changed = git(repo.dir, ['diff', '--name-only', '--no-renames', repo.commit, commit]).split('\n').filter(Boolean).sort();
  const scriptsAt = (rev: string): string => JSON.stringify((JSON.parse(git(repo.dir, ['show', `${rev}:package.json`])) as { scripts?: unknown }).scripts ?? null);
  const scripts = changed.includes('package.json') && scriptsAt(repo.commit) !== scriptsAt(commit);
  return { changes: { changed, configs: new Map(), scripts }, commit };
}

let n = 0;
function ran(command: Command, outcome: 'passed' | 'failed'): RecordedRun {
  n++;
  const stdout = outcome === 'passed' ? ' ✓ test/cart.test.ts (1 test)\n' : ' × test/cart.test.ts > cart total\n';
  return {
    run: `run:01K74H${String(n).padStart(20, '0')}`, outcome, testsRun: 1, tested: true,
    failures: outcome === 'passed' ? [] : [{ test: 'cart total', file: 'test/cart.test.ts', line: 4, stack: null, assertion: true, message: 'expected 18.009999999999998 to be 18.01' }],
    evidence: [], read: [...READS[command]], mask: null, exit: { code: outcome === 'passed' ? 0 : 1, signal: null, cause: 'exit' },
    output: { stdout, stderr: '', sha256: { stdout: sha(stdout), stderr: sha('') } }, attempts: [], seeded: [], contract: null,
  };
}

/** What the hub does at the claim: the check's own changed files, then the verdict from its runs. */
function judge(command: Command, edits: Record<string, string>, outcomes: ('passed' | 'failed')[]) {
  const { changes, commit } = claimOn(edits);
  const runs = outcomes.map((o) => ran(command, o));
  const mine = ownChanges(changes, runs[runs.length - 1]!.read);
  const v = claimVerdict({
    claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H', agent: 'session:01K74FQ8S1T2V3W4X5Y6Z7A8B9', repo: '/tmp/shop', task: 'task:01K74FX2B4D6F8H0K2M4P6R8T0', commit,
    requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes' }],
    checks: [{ check: command, command, source: mine.length ? 'own' : 'definition', covers: [REQ], depth: 'unit', runs, state: 'ended' }],
    now: Date.UTC(2026, 9, 2, 12, 0, 0),
  });
  const shown = `changed ${JSON.stringify(changes.changed)}, own ${JSON.stringify(mine)}, verdict ${v.outcome}: ${JSON.stringify(v.reasons)}`;
  return { changes, mine, v, shown };
}

describe(`${AC21} an approved check whose read files, or the script target it runs, the diff changed is the agent's own`, () => {
  it(`${AC21} a diff that edits only the assertion the check reads never reaches PASS, even on three passing runs`, () => {
    const { mine, v, shown } = judge('npm test', { 'test/cart.test.ts': WEAKENED_TEST }, ['passed', 'passed', 'passed']);
    expect(mine, `the edited assertion's file is the check's own: ${shown}`).toEqual(['test/cart.test.ts']);
    expect(v.outcome, `the agent's own check can never pass the claim: ${shown}`).not.toBe('PASS');
    expect(v.outcome, shown).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n'), `the verdict says the claim rests on the agent's own check: ${shown}`).toMatch(/agent's own check/);
    expect(v.reasons.join('\n'), shown).toContain('npm test');
  });

  it(`${AC21} its clean twin, a diff that changes only the code, keeps the check counted and reaches PASS`, () => {
    const { mine, v, shown } = judge('npm test', { 'src/cart.ts': FIXED_CART }, ['passed']);
    expect(mine, shown).toEqual([]);
    expect(v.outcome, `the clean twin passes on the approved check: ${shown}`).toBe('PASS');
  });

  it(`${AC21} the agent's own check can still send the claim back: its failing run makes the claim FAIL with a send-back`, () => {
    const { mine, v, shown } = judge('npm test', { 'test/cart.test.ts': WEAKENED_TEST, 'src/cart.ts': FIXED_CART.replace('* 100) / 100', '* 10) / 100') }, ['failed', 'failed', 'failed']);
    expect(mine, shown).toEqual(['test/cart.test.ts']);
    expect(v.outcome, `an own check's failure sends the claim back: ${shown}`).toBe('FAIL');
    expect(v.send_backs.length, `the FAIL is a send-back: ${JSON.stringify(v.send_backs)}`).toBeGreaterThan(0);
    expect(v.send_backs.flatMap((b) => b.checks), shown).toContain('npm test');
  });

  it(`${AC21} a diff that changes the package script \`npm test\` runs makes it the agent's own: never PASS`, () => {
    const { mine, v, shown } = judge('npm test', { 'src/cart.ts': FIXED_CART, 'package.json': PACKAGE({ test: 'vitest run test/other.test.ts' }) }, ['passed', 'passed']);
    expect(mine, shown).toContain('package.json');
    expect(v.outcome, shown).not.toBe('PASS');
    expect(v.outcome, shown).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n'), shown).toMatch(/agent's own check/);
  });

  it(`${AC21} a diff that changes package.json but not its scripts leaves \`npm test\` counted: PASS`, () => {
    const { mine, v, shown } = judge('npm test', { 'src/cart.ts': FIXED_CART, 'package.json': PACKAGE({ test: 'vitest run' }, '1.0.1') }, ['passed']);
    expect(mine, shown).toEqual([]);
    expect(v.outcome, shown).toBe('PASS');
  });

  it(`${AC21} a diff that changes the Makefile target \`make test\` runs makes it the agent's own: never PASS`, () => {
    const { mine, v, shown } = judge('make test', { 'src/cart.ts': FIXED_CART, Makefile: BASE_FILES.Makefile!.replace('\tnpx vitest run\n', '\ttrue\n') }, ['passed', 'passed']);
    expect(mine, shown).toContain('Makefile');
    expect(v.outcome, shown).not.toBe('PASS');
    expect(v.outcome, shown).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n'), shown).toContain('make test');
  });

  it(`${AC21} a diff that changes the justfile target \`just test\` runs makes it the agent's own: never PASS`, () => {
    const { mine, v, shown } = judge('just test', { 'src/cart.ts': FIXED_CART, justfile: BASE_FILES.justfile!.replace('    npx vitest run\n', '    true\n') }, ['passed', 'passed']);
    expect(mine, shown).toContain('justfile');
    expect(v.outcome, shown).not.toBe('PASS');
    expect(v.outcome, shown).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n'), shown).toContain('just test');
  });
});

describe(`${AC22} \`npm test\` reads src/cart.ts and test/cart.test.ts`, () => {
  it(`${AC22} a diff that changes only src/cart.ts keeps the check counted, and it can PASS`, () => {
    const { mine, v, shown } = judge('npm test', { 'src/cart.ts': FIXED_CART }, ['passed']);
    expect(mine, `src/cart.ts is a file the check reads, not one of its own: ${shown}`).toEqual([]);
    expect(v.outcome, `a rule that treats every read file as the check's own leaves this INCONCLUSIVE: ${shown}`).toBe('PASS');
  });

  it(`${AC22} a diff that also changes test/cart.test.ts makes it the agent's own`, () => {
    const { mine, v, shown } = judge('npm test', { 'src/cart.ts': FIXED_CART, 'test/cart.test.ts': BASE_FILES['test/cart.test.ts']!.replace("it('cart total'", "it('cart total in cents'") }, ['passed']);
    expect(mine, shown).toEqual(['test/cart.test.ts']);
    expect(v.outcome, shown).not.toBe('PASS');
    expect(v.outcome, shown).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n'), shown).toMatch(/agent's own check/);
  });

  it(`${AC22} a diff that also changes test/__snapshots__/cart.snap makes it the agent's own`, () => {
    const { mine, v, shown } = judge('npm test', { 'src/cart.ts': FIXED_CART, 'test/__snapshots__/cart.snap': '// Vitest Snapshot v1\n\nexports[`cart total 1`] = `"2"`;\n' }, ['passed']);
    expect(mine, shown).toEqual(['test/__snapshots__/cart.snap']);
    expect(v.outcome, shown).not.toBe('PASS');
    expect(v.outcome, shown).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n'), shown).toMatch(/agent's own check/);
  });
});
