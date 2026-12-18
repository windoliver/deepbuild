import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atEnd, tempDir, type Line } from './temp.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;

export interface Hub { root: string; home: string; confirms(yes: boolean): void; prompts(): string[] }

function hubEnv(home: string, confirm: string): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([key]) => !/^(DEEP_|XDG_|OPENAI_|GH_|GITHUB_|VITEST)/.test(key) && key !== 'NODE_OPTIONS');
  return { ...Object.fromEntries(kept), HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', DEEP_HUB_TEST_CONFIRM: confirm };
}
async function stopped(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((done) => child.once('exit', done));
  child.kill('SIGTERM');
  const late = setTimeout(() => child.kill('SIGKILL'), 30_000);
  await exited;
  clearTimeout(late);
}
export async function startHub(): Promise<Hub> {
  if (!existsSync(CLI)) throw Error('BLOCKED: no packages/cli/dist/main.js; run npm run build --workspaces');
  const dir = tempDir('hub');
  const home = join(dir, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  const confirm = join(dir, 'confirm');
  const answer = join(dir, 'answer');
  const log = join(dir, 'prompts');
  writeFileSync(confirm, `#!/bin/sh\nprintf '%s\\0' "$1" >> '${log}'\n[ "$(cat '${answer}')" = yes ]\n`, { mode: 0o755 });
  writeFileSync(answer, 'yes');
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: hubEnv(home, confirm), stdio: ['ignore', 'pipe', 'pipe'] });
  atEnd(() => stopped(child));
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (text: string) => (err += text));
  await new Promise<void>((resolve, reject) => {
    const failed = (): void => reject(Error(`BLOCKED: deep hub run didn't start: exit ${child.exitCode}: ${err.slice(-1500)}`));
    const timer = setTimeout(failed, 120_000);
    child.once('exit', failed);
    child.stdout!.setEncoding('utf8').on('data', (text: string) => { out += text; if (out.includes('\n')) { clearTimeout(timer); resolve(); } });
  });
  return { root, home, confirms: (yes) => writeFileSync(answer, yes ? 'yes' : 'no'), prompts: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\0').filter(Boolean) : []) };
}

export function call(hub: Hub, method: string, params: Line): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no answer to ${method} in 300 s`)); }, 300_000);
    let buffer = '';
    let lines = 0;
    sock.setEncoding('utf8').on('error', reject).on('data', (chunk: string) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, at)) as Line;
        buffer = buffer.slice(at + 1);
        lines += 1;
        if (lines === 1) sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`);
        else if (lines === 2) sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
}
export function deep(hub: Hub, args: string[]): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: hub.home, env: hubEnv(hub.home, join(dirname(hub.home), 'confirm')), stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 });
    let out = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text: string) => (out += text));
    child.on('close', (code) => resolve({ code, out }));
  });
}

export interface Staged { stage: string; folder: string; digest: string; card: string; activate(): Promise<Line>; sayYes(): Promise<void> }
export async function stagedAndVerified(hub: Hub, from: string, digest: string): Promise<Staged> {
  const staged = await call(hub, 'extension.stage', { from, digest, built_by: 'agent' });
  const stage = String(staged.result?.stage);
  const verified = await call(hub, 'extension.verify', { stage });
  const ask = verified.result?.ask as string | undefined;
  if (!ask) throw Error(`BLOCKED: ${from} raised no card: ${JSON.stringify([staged, verified]).slice(0, 1500)}`);
  const shown = await call(hub, 'ask.card', { ask });
  return {
    stage, digest, card: JSON.stringify(shown.result), folder: join(hub.root, 'extensions', 'staged', stage),
    activate: () => call(hub, 'extension.activate', { stage }),
    sayYes: async () => {
      const options = (shown.result?.options ?? shown.result?.card?.options ?? []) as Line[];
      const yes = options.find((option) => option.decision === 'allow');
      const answered = await deep(hub, ['inbox', 'answer', ask, String(yes?.id)]);
      if (answered.code !== 0) throw Error(`BLOCKED: ${ask} wasn't answered on the trusted path: ${answered.out.slice(-800)}`);
    },
  };
}
