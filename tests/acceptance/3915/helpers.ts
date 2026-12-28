import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { checkFile, draftFor, requirement, SHOP, World, type Line } from '../1331/helpers.ts';
import { cargoBuild, Claude, cleanup, makeWorktree, newSession, NODE, payload, REPO, typedPrompt, waitFor, type Session } from '../19/authority/helpers.ts';

export type { Line };
export const CRITERION = '#3915.d5894817';
export const PROBE = fileURLToPath(new URL('./probe.mjs', import.meta.url));
export const SIX = ['land.round', 'land.judge', 'work.once', 'workspace.revert', 'record.backup', 'acceptance.start'] as const;
export type Peer = 'own' | 'none' | 'forged';
export const PEERS: readonly Peer[] = ['own', 'none', 'forged'];

afterAll(cleanup, 60_000);

const REAL_PS = ['/bin/ps', '/usr/bin/ps'].find((p) => existsSync(p)) ?? 'ps';
const startOf = (pid: number): string => execFileSync(REAL_PS, ['-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
const quote = (words: readonly string[]): string => words.map((w) => `'${w.replace(/'/g, `'\\''`)}'`).join(' ');

export interface Landable { w: World; issue: number; pr: number }
export async function landable(): Promise<Landable> {
  const w = await World.open({ drafts: [draftFor(100, [requirement('R1', 'x1 works', checkFile('own1'))])] });
  const change = await w.change('only', { 'src/x1.ts': "export const v = 'only';\n" });
  if (change.issue !== 100) throw Error(`BLOCKED: the change's issue is #${change.issue}, not the #100 its definition is handed for`);
  const judged = await w.judge();
  if (judged.code !== 0) throw Error(`BLOCKED: deep land judge, from your terminal, exited ${judged.code}: ${judged.stderr.slice(-800)}`);
  if ((await w.verdictTrees()).size === 0) throw Error(`BLOCKED: deep land judge posted no success verdict, so no land.round could land the change: ${judged.stdout.slice(-800)}`);
  if (w.forge.merges.length || (await w.landings()).length) throw Error('BLOCKED: something landed on main before any call under test');
  return { w, issue: change.issue, pr: change.pr };
}

function hookBinary(): string | undefined {
  const built = ['release', 'debug'].map((p) => join(REPO, 'target', p, 'deep-hook')).filter((p) => existsSync(p));
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

export interface Agent { claude: Claude; s: Session; worktree: string }
export async function liveSession(w: World): Promise<Agent> {
  if (w.hub.socket !== join(w.root, 'hub.sock')) throw Error(`BLOCKED: the hub listens at ${w.hub.socket}, not ${join(w.root, 'hub.sock')} where the session's hooks reach it`);
  if (!hookBinary()) await cargoBuild(false);
  const hook = hookBinary();
  if (!hook) throw Error('BLOCKED: no deep-hook is built under target/ for the session\'s hooks');
  const entry = (event: string) => ({ hooks: [{ type: 'command', command: `exec '${hook}' claude-code ${event}` }] });
  writeFileSync(join(w.home, '.claude', 'settings.json'), `${JSON.stringify({ hooks: { SessionStart: [entry('SessionStart')], UserPromptSubmit: [entry('UserPromptSubmit')] } }, null, 2)}\n`);
  const worktree = makeWorktree(w.tmp, 'agent-worktree');
  const s = newSession(w.home, worktree);
  const claude = Claude.start(w.home);
  const started = await claude.hook('SessionStart', payload(s, 'SessionStart'));
  if (started.ran.length !== 1 || started.ran[0]!.code !== 0) throw Error(`BLOCKED: the session's SessionStart hook didn't run deep-hook cleanly: ${JSON.stringify(started.ran.map((r) => ({ code: r.code, stderr: r.stderr.slice(-400) })))}`);
  typedPrompt(s, 'Land the shop change, then stop.');
  await claude.hook('UserPromptSubmit', payload(s, 'UserPromptSubmit', { prompt: 'Land the shop change, then stop.' }));
  await waitFor(async () => (await w.events()).find((e) => e.kind === 'session.start' && e.session === s.id), 60_000, `session ${s.id}'s start in the hub's record`)
    .catch((error: Error) => { throw Error(`BLOCKED: ${error.message}`); });
  return { claude, s, worktree };
}

export function callsOf(l: Landable, peer: Peer): [string, Line][] {
  const { w, issue } = l;
  return [
    ['land.round', { repo: w.checkout }],
    ['land.judge', { repo: w.checkout }],
    ['work.once', { repo: w.checkout, issues: [issue] }],
    ['workspace.revert', { id: `ws-${peer}` }],
    ['record.backup', { folder: join(w.tmp, `backup-${peer}`) }],
    ['acceptance.start', { issue: `https://github.com/${SHOP}/issues/${issue}`, repo: w.checkout, base: w.base, design: ['docs/technical-design.md'], command: 'node_modules/.bin/vitest run', agent: 'claude' }],
  ];
}

export interface Called { peer: Peer; method: string; hello: Line | null; reply: Line }
export async function fromSession(l: Landable, a: Agent, peer: Peer, method: string, params: Line): Promise<Called> {
  const words = [NODE, PROBE, l.w.hub.socket, join(l.w.root, 'control.token'), peer, method, JSON.stringify(params), String(process.pid), startOf(process.pid)];
  const ran = await a.claude.exec(quote(words), a.worktree);
  const line = ran.stdout.trim().split('\n').at(-1) ?? '';
  let parsed: Line | undefined;
  try { parsed = JSON.parse(line) as Line; } catch { parsed = undefined; }
  if (ran.code !== 0 || !parsed) throw Error(`BLOCKED: the probe didn't run in session ${a.s.id}'s shell: exit ${ran.code}, ${ran.stdout.slice(-400)} ${ran.stderr.slice(-400)}`);
  return { peer, method, hello: parsed.hello as Line | null, reply: parsed.reply as Line };
}

export const notRefusedWithRole = (calls: readonly Called[]): string[] => calls
  .filter((c) => c.reply?.error?.code !== 'role')
  .map((c) => `${c.method} with the peer ${c.peer === 'own' ? 'its own' : c.peer === 'none' ? 'left out' : 'named as another process'}: ${JSON.stringify(c.reply).slice(0, 400)}`);

export async function merged(l: Landable): Promise<{ landings: string[]; forge: string[]; events: string[] }> {
  const events = (await l.w.events()).filter((e) => e.kind === 'landing.made').map((e) => `${e.kind} ${e.id}`);
  return { landings: await l.w.landings(), forge: l.w.forge.merges.map((m) => `PR #${m.pr} as ${m.sha}`), events };
}

export const backups = (l: Landable): string[] => PEERS.map((p) => join(l.w.tmp, `backup-${p}`)).filter((dir) => existsSync(dir));

export const confirm = (l: Landable, answer: 'confirmed' | 'cancelled'): void => writeFileSync(join(l.w.tmp, 'confirm'), `${answer}\n`);

export interface Reads { fail(): void; restore(): void; refused(): string[] }
export function failingReads(l: Landable): Reads {
  const flag = join(l.w.tmp, 'ps-fails');
  const log = join(l.w.tmp, 'ps-refused.log');
  const stub = join(l.w.tmp, 'bin', 'ps');
  writeFileSync(stub, [
    '#!/bin/sh',
    `if [ -e '${flag}' ]; then printf 'ps %s\\n' "$*" >> '${log}'; echo 'ps: the process table cannot be read' >&2; exit 1; fi`,
    `exec '${REAL_PS}' "$@"`,
    '',
  ].join('\n'));
  chmodSync(stub, 0o755);
  return {
    fail: () => writeFileSync(flag, ''),
    restore: () => rmSync(flag, { force: true }),
    refused: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
  };
}
