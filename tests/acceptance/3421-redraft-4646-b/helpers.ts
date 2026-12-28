import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';
import {
  addWorktree, bash, buildDeepHook, childEnv, edit, gitDirOf, installDefaults, link, makeHome, makeRepo, newSession, NODE, own, REPO,
  rootOf, tempDir, write, writeRules, type Line, type Session,
} from '../316/helpers.ts';

export const TAG = '#3421.8b9bca28';
const HUB_SCRIPT = fileURLToPath(new URL('./stand-in-hub.mjs', import.meta.url));

export interface Call { label: string; home: string; cwd: string; input: string }

export const FORMS = ['deny-json', 'held-exit-2', 'reordered-unicode', 'escaped-255', 'empty-1'] as const;
export type Form = (typeof FORMS)[number];

const BLOCKED_SHELL = [
  'pkill -f node',
  'echo hi',
  'killall node',
  'fuser -k 8080/tcp',
  'kill-port 3000',
  'lsof -t -i:3000 | xargs kill',
  'pgrep -f node | xargs kill -9',
  'for p in $(pgrep -f node); do kill "$p"; done',
  'env killall node',
  'sudo pkill -f node',
  "bash <<'EOF'\npkill -f node\nEOF",
  'lsof -i:3000',
  'pgrep -f node',
  "rg 'pkill' src/",
  "git commit -m 'remove the pkill call'",
  "cat > notes.txt <<'EOF'\npkill -f node\nkillall x\nEOF",
];
const DISPATCH_SHELL = [
  'gh workflow run deploy.yml --ref release-1 -f env=prod -f tag=v1',
  'gh api repos/acme/app/actions/workflows/deploy.yml/dispatches -f ref=release-1',
  `curl -X POST -H 'Accept: application/vnd.github+json' https://api.github.com/repos/acme/app/actions/workflows/deploy.yml/dispatches -d '{"ref":"release-1"}'`,
  'gh run rerun 123456',
];
const CORPUS_SHELL = [
  'gh workflow run deploy.yml --ref main',
  'echo pkill -f node',
  "rg 'pkill -f node' .",
  'true  # pkill -f node',
  "cat > notes.txt <<'EOF'\npkill -f node\nEOF",
];

export function recordedCalls(): Call[] {
  const calls: Call[] = [];
  const add = (label: string, home: string, s: Session, body: Line, cwd: string = s.cwd): void => {
    calls.push({ label, home, cwd, input: JSON.stringify(body) });
  };

  const plain = makeHome();
  installDefaults(plain);
  const ps = newSession(plain);
  for (const command of BLOCKED_SHELL) add(`blocked.test.ts: Bash ${JSON.stringify(command)}`, plain, ps, bash(ps, command));
  for (const command of DISPATCH_SHELL) add(`dispatch.test.ts: Bash ${JSON.stringify(command)}`, plain, ps, bash(ps, command));
  for (const command of CORPUS_SHELL) add(`corpus.test.ts: Bash ${JSON.stringify(command)}`, plain, ps, bash(ps, command));

  const empty = makeHome();
  writeRules(empty, { v: 1, entries: {} });
  const es = newSession(empty);
  add('blocked.test.ts: Bash "pkill -f node" with a rules.json of no entries', empty, es, bash(es, 'pkill -f node'));

  const gitHome = makeHome();
  installDefaults(gitHome);
  const repo = makeRepo();
  const w1 = addWorktree(repo, 'w1');
  const w2 = addWorktree(repo, 'w2');
  const gs = newSession(gitHome, w1);
  const main = repo.dir;
  const gitDir = gitDirOf(repo);
  const gitCalls: [string, Line][] = [
    ['git stash', {}],
    ['git -C <w2> status', {}],
    ['git stash push -m wip-tag', {}],
    ['git status', {}],
    ['git stash pop', {}],
    ['cd <main> && git status', {}],
    ['git --git-dir=<gitdir> --work-tree=<main> status', {}],
    ['git --git-dir=<gitdir> log -1', {}],
    ['GIT_DIR=<gitdir> git status', {}],
    ['git -C <main> status', { agent_id: 'ad649ec810ae38d1e', agent_type: 'general-purpose' }],
    ['git -C <w1> status', {}],
    ['git log -1', {}],
    ['git -C <main> status', {}],
  ];
  for (const [shape, extra] of gitCalls) {
    const command = shape.replaceAll('<w1>', w1).replaceAll('<w2>', w2).replaceAll('<main>', main).replaceAll('<gitdir>', gitDir);
    const who = 'agent_id' in extra ? ' from a subagent' : '';
    add(`git.test.ts: Bash ${JSON.stringify(shape)}${who}, from the worktree w1`, gitHome, gs, bash(gs, command, extra), w1);
  }

  const configHome = makeHome();
  installDefaults(configHome);
  const cs = newSession(configHome);
  const codex = join(configHome, '.codex', 'config.toml');
  const claude = join(configHome, '.claude', 'settings.json');
  const skill = join(configHome, '.claude', 'skills', 'mine', 'SKILL.md');
  const ordinary = join(cs.cwd, 'notes.md');
  for (const f of [codex, claude, skill, ordinary]) {
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, '');
  }
  add('config.test.ts: Edit ~/.claude/settings.json', configHome, cs, edit(cs, claude));
  add('config.test.ts: Write ~/.codex/config.toml', configHome, cs, write(cs, codex));
  add('config.test.ts: Bash "sed -i s/a/b/ ~/.codex/config.toml"', configHome, cs, bash(cs, `sed -i s/a/b/ ${codex}`));
  add('config.test.ts: Edit ~/.claude/skills/mine/SKILL.md', configHome, cs, edit(cs, skill));
  add('config.test.ts: Edit <work>/notes.md', configHome, cs, edit(cs, ordinary));
  add('config.test.ts: Write <work>/out.txt', configHome, cs, write(cs, join(cs.cwd, 'out.txt')));
  add('corpus.test.ts: Bash "sed -i s/a/b/ ~/.claude/settings.json"', configHome, cs, bash(cs, `sed -i s/a/b/ ${claude}`));

  const linkHome = makeHome();
  installDefaults(linkHome);
  const parent = dirname(linkHome);
  const target = join(parent, 'dotfiles', 'claude.json');
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, '{}');
  link(target, join(linkHome, '.claude', 'settings.json'));
  const viaLink = join(parent, 's');
  link(target, viaLink);
  const ls = newSession(linkHome, linkHome);
  add('symlink.test.ts: Edit the dotfiles file ~/.claude/settings.json links to', linkHome, ls, edit(ls, target));
  add('symlink.test.ts: Bash "sed -i s/a/b/ ../dotfiles/claude.json"', linkHome, ls, bash(ls, 'sed -i s/a/b/ ../dotfiles/claude.json'));
  add('symlink.test.ts: Write through a fresh symlink to the dotfiles file', linkHome, ls, write(ls, viaLink));
  add('symlink.test.ts: Write ~/work/x.md', linkHome, ls, write(ls, join(linkHome, 'work', 'x.md')));

  return calls;
}

export interface Out { code: number | null; signal: NodeJS.Signals | null; stdout: Buffer; stderr: Buffer; timedOut: boolean }

export function runHook(binary: string, call: Call): Promise<Out> {
  return new Promise((resolve) => {
    const child = spawn(binary, ['claude-code', 'PreToolUse'], { cwd: call.cwd, env: childEnv(call.home), stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let timedOut = false;
    child.stdout.on('data', (d: Buffer) => stdout.push(d));
    child.stderr.on('data', (d: Buffer) => stderr.push(d));
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 30_000); // deadline: a hook that hangs is ended so the run reports it instead of stalling
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr), timedOut });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(call.input);
  });
}

export function prepare(call: Call, socket: string | null): void {
  const root = rootOf(call.home);
  for (const name of readdirSync(root)) {
    if (name !== 'rules.json') rmSync(join(root, name), { recursive: true, force: true });
  }
  if (socket !== null) writeFileSync(join(root, 'config.json'), `${JSON.stringify({ hub: { address: `unix:${socket}`, forwarded: true } })}\n`);
}

function spooled(dir: string): string {
  if (!existsSync(dir)) return '';
  return readdirSync(dir).map((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? spooled(path) : readFileSync(path, 'utf8');
  }).join('\n');
}

const idOf = (line: string): string | undefined => {
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string' ? (value as { id: string }).id : undefined;
  } catch {
    return undefined;
  }
};

export function missed(out: Out, call: Call, hub: StandIn | null): string | null {
  if (out.timedOut) return 'the hook was killed at 30 s';
  const line = out.stderr.toString('utf8').split('\n').find((l) => /^deep-hook: (could not spool|spooled )/.test(l) || l.includes('within 500 ms'));
  if (line !== undefined) return `the hook ran out of time: ${line}`;
  const spool = spooled(join(rootOf(call.home), 'spool'));
  if (spool.includes('"late":true')) return 'the hub was late: the request was spooled marked late';
  if (hub !== null) {
    const seen = new Set(existsSync(hub.seen) ? readFileSync(hub.seen, 'utf8').split('\n') : []);
    const unsent = spool.split('\n').map(idOf).find((id) => id !== undefined && !seen.has(id));
    if (unsent !== undefined) return `the hook decided before its request ${unsent} reached the stand-in hub`;
  }
  return null;
}

export function tookReply(form: Form, out: Out): boolean {
  const said = `${out.stdout.toString('utf8')}${out.stderr.toString('utf8')}`;
  switch (form) {
    case 'deny-json': return out.code === 0 && said.includes('stand-in hub: ');
    case 'held-exit-2': return out.code === 2 && said.includes('stand-in hub holds this: ');
    case 'reordered-unicode': return out.code === 0 && said.includes('stand-in hub: é');
    case 'escaped-255': return out.code === 255 && said.includes('stand-in hub: é');
    case 'empty-1': return out.code === 1 && said === '';
  }
}

const text = (b: Buffer): string => JSON.stringify(b.toString('utf8'));
export function difference(base: Out, head: Out): string | null {
  if (base.code !== head.code || base.signal !== head.signal) {
    return `exit ${head.code}${head.signal ? ` (${head.signal})` : ''} where the merge base's exits ${base.code}${base.signal ? ` (${base.signal})` : ''}; stdout ${text(head.stdout)} vs ${text(base.stdout)}, stderr ${text(head.stderr)} vs ${text(base.stderr)}`;
  }
  for (const stream of ['stdout', 'stderr'] as const) {
    const a = base[stream];
    const b = head[stream];
    if (a.equals(b)) continue;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return `${stream} differs from byte ${i} (${b.length} bytes vs the merge base's ${a.length}): ${text(b.subarray(i, i + 120))} where the merge base's has ${text(a.subarray(i, i + 120))}`;
  }
  return null;
}

function copyBinary(from: string): string {
  const dir = tempDir();
  const to = join(dir, 'deep-hook');
  copyFileSync(from, to);
  chmodSync(to, 0o755);
  spawnSync(to, ['--version'], { stdio: 'ignore', timeout: 30_000 }); // deadline: the first exec of a new binary is slow on macOS; warm it once
  return to;
}

export async function headBinary(): Promise<string> {
  return copyBinary(await buildDeepHook());
}

const TARGET = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
function mergeBase(): string {
  for (const ref of ['origin/main', 'main']) {
    const r = spawnSync('git', ['merge-base', 'HEAD', ref], { cwd: REPO, encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return '';
}

export function useMergeBase(): () => { rev: string; binary: string } {
  let error = '';
  let bins = '';
  let found: { rev: string; binary: string } | undefined;
  beforeAll(() => {
    const rev = mergeBase();
    if (!rev) { error = 'git merge-base HEAD origin/main (or main) gave no commit'; return; }
    const place = join(TARGET(), 'acceptance-3421-base');
    const src = join(place, `src-${rev.slice(0, 12)}`);
    if (!existsSync(join(src, '.exported'))) {
      rmSync(src, { recursive: true, force: true });
      mkdirSync(src, { recursive: true });
      const tar = `${src}.tar`;
      const a = spawnSync('git', ['archive', '--format=tar', '-o', tar, rev], { cwd: REPO, encoding: 'utf8' });
      const x = a.status === 0 ? spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' }) : a;
      rmSync(tar, { force: true });
      if (x.status !== 0) { error = `exporting the merge base ${rev} failed: ${x.stderr}`; return; }
      writeFileSync(join(src, '.exported'), rev);
    }
    const env = { ...process.env, CARGO_TARGET_DIR: join(place, 'target') };
    const args = ['build', '--locked', '-q', '-p', 'deep-hook'];
    const b = spawnSync('cargo', args, { cwd: src, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env, timeout: 3 * 3_600_000 }); // deadline: a cold build of deep-hook and deep-contracts on a loaded machine
    if (b.status !== 0) { error = `cargo ${args.join(' ')} at the merge base ${rev} failed: ${b.error?.message ?? ''}${(b.stderr ?? '').slice(-4000)}`; return; }
    bins = mkdtempSync(join(tmpdir(), 'dh3421-base-'));
    const binary = join(bins, 'deep-hook');
    copyFileSync(join(place, 'target', 'debug', 'deep-hook'), binary);
    chmodSync(binary, 0o755);
    spawnSync(binary, ['--version'], { stdio: 'ignore', timeout: 30_000 }); // deadline: the first exec of a new binary is slow on macOS; warm it once
    found = { rev, binary };
  }, 4 * 3_600_000); // deadline: the merge base's export and cold build, under the shared machine's load
  afterAll(() => { if (bins) rmSync(bins, { recursive: true, force: true }); });
  return () => {
    if (error || !found) throw Error(`BLOCKED: the merge base's deep-hook is not there to compare with: ${error || 'its build did not run'}`);
    return found;
  };
}

export interface StandIn { socket: string; control: string; seen: string }
export async function standInHub(): Promise<StandIn> {
  const dir = tempDir();
  const socket = join(dir, 'hub.sock');
  const control = join(dir, 'form');
  const seen = join(dir, 'seen');
  writeFileSync(control, 'deny-json');
  const child = spawn(NODE, [HUB_SCRIPT, socket, control, seen], { cwd: dir, env: childEnv(dir), stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 30_000); // deadline: a stand-in hub that never listens is reported, not waited on
    child.stdout.setEncoding('utf8').on('data', (d: string) => { if (d.includes('ready')) { clearTimeout(timer); resolve(true); } });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the stand-in hub did not listen at ${socket}: ${err.slice(0, 2000)}`);
  return { socket, control, seen };
}

export function useForm(hub: StandIn, form: Form): void {
  writeFileSync(hub.control, form);
}
