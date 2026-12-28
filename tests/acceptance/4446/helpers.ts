import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { openTrust } from '../../../packages/record/src/index.ts';
import { agentWorld, Conn, doneYaml, events, NODE, ulid, type Ev, type Line, type Outcome, type World } from '../26/helpers.ts';

const FAILS = 'node checks/fails.mjs';
const FILES = { '.deepbuild/done.yaml': doneYaml().replaceAll('run: "false"', `run: "${FAILS}"`), 'checks/fails.mjs': 'process.exitCode = 1;\n' };

export function trustedWorld(): Promise<World> {
  return agentWorld({
    files: FILES,
    seeded: async (s, _session, worktree) => { await (await openTrust({ record: s.record, now: s.now })).answer({ writer: 'app', actor: 'you', scope: 'you' }, worktree, true); },
  });
}

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' } }).trim();

export const headOf = (worktree: string): string => git(worktree, 'rev-parse', 'HEAD');

export function commitEmpty(worktree: string, message: string): string {
  git(worktree, 'commit', '-q', '--allow-empty', '-m', message);
  return headOf(worktree);
}

export const handleOf = (value: { claim?: unknown; event?: unknown } | undefined): string =>
  typeof value?.claim === 'string' ? value.claim : `claim:${String(value?.event)}`;

export async function claimMade(world: World, claim: string): Promise<Ev | undefined> {
  return (await events(world.hub)).find((e) => e.kind === 'claim.made' && `claim:${e.id}` === claim);
}

export const runsStarted = async (world: World): Promise<Ev[]> => (await events(world.hub)).filter((e) => e.kind === 'run.started');

export const TASK_REF = /^(task:[0-9A-Za-z]+|session:[0-9A-Za-z-]+#[A-Za-z0-9][A-Za-z0-9._-]*)$/;

export function refusalOf(o: Outcome, what: string): Line {
  expect(o.protocolError, `${what} is refused as a tool result, not a JSON-RPC error: ${JSON.stringify(o.reply).slice(0, 1500)}`).toBe(false);
  expect(o.isError, `${what} is refused: ${JSON.stringify(o.reply).slice(0, 1500)}`).toBe(true);
  expect(typeof o.value?.code, `${what}: the refusal carries its code: ${JSON.stringify(o.value)}`).toBe('string');
  return o.value as Line;
}

const HOOK_CLIENT = fileURLToPath(new URL('../26/fixtures/agent.mjs', import.meta.url));
let seq = BigInt(Date.now()) * 1_000_000n;

function hookFromHere(w: World, session: string, transcript: string, event: string, extra: Line): void {
  const payload: Line = { session_id: session, transcript_path: transcript, cwd: w.wt.path, hook_event_name: event, permission_mode: 'default', ...extra };
  const request = { v: 1, agent: 'claude-code', event, seq: String(seq += 1000n), id: ulid(), matched: [], payload };
  const r = spawnSync(NODE, [HOOK_CLIENT, 'hook', w.hub.socket, JSON.stringify(request)], { cwd: w.wt.path, encoding: 'utf8', timeout: 30_000 });
  let lines: unknown = [];
  try { lines = (JSON.parse(r.stdout ?? '') as { lines?: unknown }).lines; } catch { lines = []; }
  if (!(Array.isArray(lines) && lines.some((l) => typeof l === 'string' && /"ack"/.test(l)))) throw Error(`BLOCKED: the hub didn't acknowledge ${event} from this test process: ${r.stdout}${r.stderr}`);
}

export interface SocketSession { call(tool: string, args: Line): Promise<Line>; close(): void }

export async function sessionOfThisProcess(w: World): Promise<SocketSession> {
  const session = randomUUID();
  const transcript = join(w.home, '.claude/projects', w.wt.path.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: session, cwd: w.wt.path, message: { role: 'user', content: 'start' } })}\n`);
  hookFromHere(w, session, transcript, 'SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
  hookFromHere(w, session, transcript, 'UserPromptSubmit', { prompt: 'fix the login page', prompt_id: randomUUID() });
  hookFromHere(w, session, transcript, 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${randomUUID()}` });
  const { conn, answer } = await Conn.open(w.hub.socket, { hello: 'mcp' });
  if (answer?.role !== `mcp:${session}`) throw Error(`BLOCKED: a deep mcp connection from this test process isn't bound to its own session ${session}: ${JSON.stringify(answer)}`);
  return { call: (tool, args) => conn.call('mcp.call', { tool, arguments: args }, 120_000), close: () => conn.close() };
}
