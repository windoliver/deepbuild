// A running hub for AC28's stops (README: The surface): the world and `deep hub run` of tests/acceptance/29/h-d.ts
// (imported for its Session, record reads and cleanup), with this suite's repository, its definition's checks and the
// planted sorter DEEP_HUB_TEST_SORTER, which only tests set (holds.ts: a stop's question answered "proceed").
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { childEnv, CLI, DEFAULT_RULES, NODE, own, parseObject, REPO, req, SETTINGS, sleep, tempDir, type Draft, type Hub, type Line, type World } from '../29/h-d.ts';

export const PROMPT = 'Make the receipt show the cart total of $18.01.';
export const TYPECHECK = '.deepbuild/checks/typecheck.sh';
export const JOURNEY = '.deepbuild/checks/journey.sh';
export const REPRO = '.deepbuild/checks/repro.sh';
const CHECKS: Record<string, string> = {
  [TYPECHECK]: '#!/bin/sh\n# The cart type-checks: no BROKEN marker in src/cart.ts.\nif grep -q BROKEN src/cart.ts; then echo "src/cart.ts: type error at BROKEN" >&2; exit 1; fi\nexit 0\n',
  [JOURNEY]: '#!/bin/sh\n# The checkout journey: the receipt shows the cart total.\nsleep 1\ngrep -q "18" src/cart.ts\n',
  [REPRO]: '#!/bin/sh\n# Reproduces the bug: the receipt must show $18.01.\ngrep -q "18.01" src/cart.ts\n',
};

/** The definition handed for PROMPT: a 1 s typecheck and a journey whose last clean runs took 300 s, and, with `repro`, the reproduction check. */
export function draft(o: { repro?: boolean } = {}): Draft {
  const requirements = [
    { ...req('R1', 'The cart type-checks', { check: TYPECHECK, on_base: 'passes', depth: 'unit' }), expected_ms: 1000 },
    { ...req('R2', 'The receipt shows the cart total through checkout', { check: JOURNEY, on_base: 'passes', depth: 'integration' }), expected_ms: 300_000 },
    ...(o.repro ? [{ ...req('R3', 'The receipt shows $18.01 for the cart', { check: REPRO, on_base: 'fails', depth: 'unit' }), expected_ms: 1000 }] : []),
  ];
  return { ask: PROMPT, requirements, deliverables: ['src/cart.ts'], budget: null };
}

function git(home: string, cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}
/** h-d's world, laid out the same way, with this suite's repository: src/cart.ts at $18.00 and the three check files. */
export function cartWorld(drafts: Draft[]): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, '.deepbuild', 'checks'), { recursive: true });
  writeFileSync(join(repo, 'src', 'cart.ts'), "export const total = '$18.00';\n");
  for (const [path, body] of Object.entries(CHECKS)) writeFileSync(join(repo, path), body, { mode: 0o755 });
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node -e 0' } }, null, 2)}\n`);
  git(tmp, repo, ['init', '-q', '-b', 'main']);
  git(tmp, repo, ['add', '.']);
  git(tmp, repo, ['commit', '-q', '-m', 'base']);
  const base = git(tmp, repo, ['rev-parse', 'HEAD']);
  const draftsFile = join(tmp, 'drafts.json');
  writeFileSync(draftsFile, `${JSON.stringify({ drafts }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: realpathSync(repo), confirm, drafts: draftsFile, work, base };
}

/** h-d's startHub with more test settings in its environment (here DEEP_HUB_TEST_SORTER); a hub that doesn't start is BLOCKED. */
export async function startHubWith(w: World, extra: Record<string, string> = {}): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, ...extra });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    sleep(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}
