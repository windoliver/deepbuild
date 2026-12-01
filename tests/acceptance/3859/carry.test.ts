import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { CheckResult, CheckRunnerFill, CheckSpec } from '../../../packages/conformance/src/index.ts';
import { leaseKinds, portKind } from '../../../packages/env-local/src/index.ts';
import { openCheckouts } from '../../../packages/gate/src/index.ts';
import { openLeases } from '../../../packages/leases/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
const tempDir = (): string => {
  const dir = realpathSync(mkdtempSync('/tmp/dh3859-'));
  made.push(dir);
  return dir;
};
const HOME = tempDir();
process.env.HOME = HOME;
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// deadline: the supervisor's ask unblock deadline, as suite 31 sets it; no ask is raised here
const UNBLOCK_MS = 2 * 86_400_000;
// deadline: the check's own deadline, handed to the kind, which reads one file and never waits on it
const CHECK_DEADLINE_MS = 60_000;
// deadline: bounds one test's git work and claims, so a gate that hangs fails the test instead of holding the file open
const TEST_MS = 120_000;

function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin', HOME, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test',
    },
  }).trim();
}

const FILES: Record<string, string> = {
  'package.json': '{ "name": "dh3859-shop", "private": true }\n',
  'README.md': 'shop\n',
  'docs/guide.md': 'guide\n',
  'src/cart.ts': 'export const total = (items: number[]): number => items.reduce((a, b) => a + b, 0);\n',
};
function makeRepo(): string {
  const dir = join(tempDir(), 'repo');
  mkdirSync(dir, { recursive: true });
  git(dir, ['init', '-q', '-b', 'main']);
  for (const [path, bytes] of Object.entries(FILES)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'base']);
  return dir;
}

function cartKind(): CheckRunnerFill & { calls: () => number } {
  let calls = 0;
  const result = (outcome: CheckResult['outcome'], message?: string): CheckResult => ({
    outcome, testsRun: 1, evidence: [], read: [], mask: null,
    failures: message ? [{ test: 'cart', file: 'checks/cart.check', line: 3, stack: null, assertion: true, message }] : [],
  });
  return {
    slot: 'check.kind@1', revision: 1, kind: 'cart',
    calls: () => calls,
    run: (s: CheckSpec, ctx) => {
      calls++;
      return existsSync(join(ctx.checkout, s.runner)) ? result('passed') : result('failed', `expected ${s.runner}`);
    },
  };
}

interface Row { first: string; verdict: string; carried: boolean; ranAgain: boolean }
async function secondClaim(inputs: string[]): Promise<Row> {
  const dir = tempDir();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const leases = await openLeases({ record, now: Date.now });
  const port = portKind();
  for (const kind of leaseKinds) await leases.declare('env-local', kind, kind.name === port.kind ? port.free : undefined);
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: UNBLOCK_MS } } }, resources: [port], leases });
  const kind = cartKind();
  const service = await openCheckouts({ store: join(dir, 'store'), root: join(dir, 'checkouts'), kinds: [kind], host: sup, leases, now: Date.now });
  try {
    const repo = makeRepo();
    const spec: CheckSpec = { kind: 'cart', runner: 'src/cart.ts', inputs, depth: 'unit', oracle: 'code', contract: null };
    const check = { check: 'cart', spec, deadline: CHECK_DEADLINE_MS, on_base: 'passes' as const, own: [] };
    const first = await service.runClaim({ claim: 'claim:one', worktree: repo, onto: 'main', checks: [check] });
    const before = kind.calls();
    rmSync(join(repo, 'src/cart.ts'));
    const second = await service.runClaim({ claim: 'claim:two', worktree: repo, onto: 'main', checks: [check], earlier: [first] });
    return { first: first.verdict, verdict: second.verdict, carried: second.checks[0]!.carried, ranAgain: kind.calls() > before };
  } finally {
    await service.close();
    await sup.close();
    await record.close();
  }
}

const RUNS_AGAIN: Row = { first: 'PASS', verdict: 'FAIL', carried: false, ranAgain: true };
const CARRIES: Row = { first: 'PASS', verdict: 'PASS', carried: true, ranAgain: false };

describe('#3859.b033d139 a check passing while src/cart.ts exists gives FAIL, carried false, on a second claim after the file is deleted, for each of these inputs as for src/**', () => {
  it.each(['./src/**', 'src/**/*.{ts,tsx}', 'src/[a-z]*.ts', '!docs/**'])('#3859.b033d139 inputs %s: the second claim, given the first as earlier, gives FAIL, carried false, as src/** does', async (glob) => {
    const row = await secondClaim([glob]);
    expect({ inputs: glob, ...row }).toEqual({ inputs: glob, ...RUNS_AGAIN });
    const reference = await secondClaim(['src/**']);
    expect({ inputs: 'src/**', ...reference }).toEqual({ inputs: 'src/**', ...RUNS_AGAIN });
    expect(row).toEqual(reference);
  }, TEST_MS);
});

describe('#3859.3b030308 runClaim reads inputs as the verdict engine does: a glob in syntax beyond ** and * matches every path, so the check runs again instead of carrying', () => {
  const cases: { what: string; inputs: string[] }[] = [
    { what: 'braces', inputs: ['docs/{a,b}.md'] },
    { what: 'a class', inputs: ['docs/[ab].md'] },
    { what: 'a question mark', inputs: ['docs/?.md'] },
    { what: 'a leading !', inputs: ['!src/**'] },
    { what: 'an escape', inputs: ['docs/\\*.md'] },
    { what: 'a leading ./', inputs: ['./docs/**'] },
    { what: 'one unread glob beside a readable one', inputs: ['docs/**', 'docs/{a,b}.md'] },
  ];
  it.each(cases)('#3859.3b030308 inputs with $what ($inputs) run again after src/cart.ts is deleted: FAIL, carried false; readable docs/** still carries', async ({ inputs }) => {
    const row = await secondClaim(inputs);
    expect({ inputs, ...row }).toEqual({ inputs, ...RUNS_AGAIN });
    const readable = await secondClaim(['docs/**']);
    expect({ inputs: ['docs/**'], ...readable }).toEqual({ inputs: ['docs/**'], ...CARRIES });
  }, TEST_MS);
});
