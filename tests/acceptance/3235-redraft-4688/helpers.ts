import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { constants, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { connect as dial } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const CLI_PATH = join('packages', 'cli', 'dist', 'main.js');
export const SKILL_FILES = 200;
export const SKILL_PATH = 'skills/shiplog';

export const blocked = (why: string): never => {
  throw Error(`BLOCKED: ${why}`);
};

export interface Load { start: number; end: number }
export interface IdleMark { at: number; ticks: unknown }
export interface Judged { status: string; reason?: string; margin?: number }
export interface Benchmark {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
}

export function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([key]) => !/^(DEEP_|CLAUDE|GIT_|VITEST|NODE_OPTIONS$)/.test(key));
  return { ...Object.fromEntries(kept), LC_ALL: 'C', ...extra };
}

function git(cwd: string, args: string[]): string {
  const run = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    env: cleanEnv({ GIT_AUTHOR_NAME: 'skill author', GIT_AUTHOR_EMAIL: 'author@example.invalid', GIT_COMMITTER_NAME: 'skill author', GIT_COMMITTER_EMAIL: 'author@example.invalid' }),
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    // deadline: one local git command on a small repository
    timeout: 120_000,
  });
  if (run.status !== 0) blocked(`git ${args.join(' ')} in ${cwd} failed: ${(run.stderr ?? '').slice(-1500)}`);
  return (run.stdout ?? '').trim();
}

function skillTree(): Map<string, { text: string; mode: number }> {
  const files = new Map<string, { text: string; mode: number }>();
  files.set('SKILL.md', {
    text: ['---', 'name: shiplog', 'description: Keeps a log of what each change ships, with the commands that check it.', '---', '', '# Ship log', '', 'Read the part that fits the change, then run its steps.', '', '```sh', 'git status --short', 'git log --oneline -n 5', '```', ''].join('\n'),
    mode: 0o644,
  });
  for (let n = 1; n < SKILL_FILES; n++) {
    const id = String(n).padStart(3, '0');
    if (n % 10 < 7) {
      const prose = Array.from({ length: 30 }, (_, k) => `Line ${k + 1} of part ${id}: say what changed, why it changed, and which check shows it.`);
      const code = ['```sh', 'git status --short', `git add notes/part-${id}.md`, `git commit -m "notes: part ${id}"`, 'git push origin HEAD', 'npm test', `claude -p "summarize part ${id}"`, `codex exec "check part ${id}"`, 'git log --oneline -n 3', '```'];
      files.set(`notes/part-${id}.md`, { text: [`# Part ${id}`, '', ...prose, '', ...code, ''].join('\n'), mode: 0o644 });
    } else {
      const steps = Array.from({ length: 36 }, (_, k) => `echo "step ${id} line ${k + 1}" >> "$LOG"`);
      files.set(`scripts/step-${id}.sh`, { text: ['#!/bin/sh', 'set -eu', 'LOG="${1:-ship.log}"', `git diff --stat HEAD~1 -- . > "step-${id}.diff"`, ...steps, ''].join('\n'), mode: 0o755 });
    }
  }
  if (files.size !== SKILL_FILES) blocked(`the fixture skill holds ${files.size} files, not ${SKILL_FILES}`);
  return files;
}

export function makeSkill(dir: string): { repo: string; commit: string; path: string } {
  const repo = join(dir, 'source');
  for (const [rel, { text, mode }] of skillTree()) {
    const file = join(repo, SKILL_PATH, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text, { mode });
  }
  git(repo, ['init', '-q']);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'the shiplog skill']);
  return { repo, commit: git(repo, ['rev-parse', 'HEAD']), path: SKILL_PATH };
}

export function mergeBase(): { sha: string; how: string } {
  const head = git(REPO, ['rev-parse', 'HEAD']);
  const base = git(REPO, ['merge-base', 'HEAD', 'origin/main']);
  if (base !== head) return { sha: base, how: 'git merge-base HEAD origin/main' };
  return { sha: git(REPO, ['rev-parse', 'HEAD^1']), how: 'HEAD^1 (HEAD is on origin/main)' };
}

export function baseTree(sha: string, dir: string): string {
  const root = join(dir, 'base-tree');
  mkdirSync(root, { recursive: true });
  const unpacked = spawnSync('/bin/sh', ['-c', 'git -C "$1" archive --format=tar "$2" | tar -x -C "$3"', 'sh', REPO, sha, root], {
    env: cleanEnv(),
    encoding: 'utf8',
    // deadline: exporting the merge base's whole tree from the local object store
    timeout: 600_000,
  });
  if (unpacked.status !== 0) blocked(`exporting the merge base ${sha} failed: ${(unpacked.stderr ?? '').slice(-1500)}`);
  const packages = existsSync(join(REPO, 'packages')) ? readdirSync(join(REPO, 'packages')).map((name) => join('packages', name)) : [];
  for (const at of ['.', ...packages]) {
    if (existsSync(join(REPO, at, 'node_modules')) && existsSync(join(root, at))) {
      cpSync(join(REPO, at, 'node_modules'), join(root, at, 'node_modules'), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    }
  }
  const built = spawnSync('npm', ['run', 'build', '--workspaces'], {
    cwd: root,
    env: cleanEnv(),
    encoding: 'utf8',
    maxBuffer: 256 << 20,
    // deadline: every workspace of the merge base built once with tsc
    timeout: 900_000,
  });
  const cli = join(root, CLI_PATH);
  if (built.status !== 0 || !existsSync(cli)) blocked(`the merge base ${sha}'s workspaces didn't build: ${String(built.stdout ?? '').slice(-1500)} ${String(built.stderr ?? '').slice(-1500)}`);
  const hooks = ['release', 'debug'].map((profile) => join('target', profile, 'deep-hook')).filter((rel) => existsSync(join(REPO, rel)));
  if (!hooks.length) blocked(`no deep-hook is built under ${join(REPO, 'target')}, which both hubs start with: run cargo build -p deep-hook first`);
  for (const rel of hooks) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    cpSync(join(REPO, rel), join(root, rel), { mode: constants.COPYFILE_FICLONE, preserveTimestamps: true });
  }
  return cli;
}

export interface Hub {
  name: string;
  propose(skill: { repo: string; commit: string; path: string }): Promise<number>;
  stop(): Promise<void>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export async function startHub(name: string, cli: string, cwd: string, home: string): Promise<Hub> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.deepbuild', 'config.json'), JSON.stringify({ runner: { login_path: '/usr/bin:/bin' } }));
  const child: ChildProcess = spawn(process.execPath, [cli, 'hub', 'run'], { cwd, env: cleanEnv({ HOME: home }), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stderr?.setEncoding('utf8').on('data', (chunk: string) => { err += chunk; });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const stop = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill('SIGTERM');
    // deadline: a hub that ignores SIGTERM for 10 s is killed
    const timer = setTimeout(() => child.kill('SIGKILL'), 10_000);
    await exited;
    clearTimeout(timer);
  };
  let socket: string;
  try {
    socket = await new Promise<string>((resolve, reject) => {
      // deadline: a hub that prints no ready line in 60 s isn't starting
      const timer = setTimeout(() => reject(Error(`BLOCKED: the ${name} hub printed no ready line in 60 s: ${err.slice(-1500)}`)), 60_000);
      child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
        out += chunk;
        const end = out.indexOf('\n');
        if (end < 0) return;
        clearTimeout(timer);
        const ready: unknown = JSON.parse(out.slice(0, end));
        const path = isRecord(ready) && ready['ready'] === true ? ready['socket'] : undefined;
        if (typeof path === 'string') resolve(path);
        else reject(Error(`BLOCKED: the ${name} hub's first line isn't its ready line: ${out.slice(0, end)}`));
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(Error(`BLOCKED: the ${name} hub exited ${String(code)} before it was ready: ${err.slice(-1500)}`));
      });
    });
  } catch (error) {
    await stop();
    throw error;
  }
  const token = readFileSync(join(home, '.deepbuild', 'app', 'hub.token'), 'utf8').trim();
  const conn = dial(socket);
  const waiting = new Map<string, { resolve: (line: Record<string, unknown>) => void; reject: (error: Error) => void }>();
  let buffer = '';
  let sent = 0;
  conn.setEncoding('utf8');
  await new Promise<void>((resolve, reject) => {
    conn.on('error', (error) => {
      reject(error);
      for (const wait of waiting.values()) wait.reject(error);
    });
    conn.on('close', () => {
      reject(Error(`the ${name} hub closed the app's connection: ${err.slice(-1500)}`));
      for (const wait of waiting.values()) wait.reject(Error(`the ${name} hub closed the app's connection: ${err.slice(-1500)}`));
    });
    conn.on('data', (chunk: Buffer | string) => {
      buffer += String(chunk);
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const line: unknown = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (!isRecord(line)) continue;
        if (line['hello'] !== undefined) conn.write(`${JSON.stringify({ v: 1, hello: 'app', token })}\n`);
        else if (line['role'] !== undefined) resolve();
        else if (typeof line['id'] === 'string' && waiting.has(line['id'])) {
          const id = String(line['id']);
          const wait = waiting.get(id);
          waiting.delete(id);
          wait?.resolve(line);
        } else if (line['error'] !== undefined && line['id'] === null) reject(Error(`the ${name} hub refused the app: ${JSON.stringify(line['error'])}`));
      }
    });
  });
  const call = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
    const id = `p${++sent}`;
    waiting.set(id, { resolve, reject });
    conn.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
  });
  return {
    name,
    async propose(skill) {
      const started = performance.now();
      const line = await call('agents.propose', { via: 'app', agents: ['claude-code'], skill });
      const ms = performance.now() - started;
      const result = line['result'];
      const files = isRecord(result) && Array.isArray(result['files']) ? result['files'].length : -1;
      if (files !== SKILL_FILES) throw Error(`BLOCKED: the ${name} hub's plan for the ${SKILL_FILES}-file skill names ${files} files: ${JSON.stringify(line).slice(0, 1500)}`);
      return ms;
    },
    async stop() {
      conn.destroy();
      await stop();
    },
  };
}
