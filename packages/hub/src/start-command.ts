// `deep start approve` and `deep start` (#1330): a run you approve, and a session started under it, through the hub's
// socket as the cli role, naming this process for the peer check: run inside an agent's process tree, a start acts as
// that session and is refused.
import { resolve } from 'node:path';
import { call, notAnswered, UNDECIDED_CODES, type Reply } from './client.js';
import { hubControl } from './paths.js';
import { visible } from './visible.js';
import { startOf } from './wire.js';

type Obj = Record<string, unknown>;
const USAGE = `Usage: deep start approve --repo <path> --issues <n>[,<n>...] --agents <agent>[,<agent>...] [--home <agent>=<folder>]...
                          [--mode <agent>=<mode>]... --at-once <n> --plan-share <percent> [--until <ISO time>] [--host <host>]... [--json]
       deep start --repo <path> --issue <n> --agent <agent> [--mode <mode>] --prompt <words> [--json]`;
const REPEATED = new Set(['--home', '--mode', '--host']);
const FLAGS = new Set(['--repo', '--issues', '--agents', '--home', '--mode', '--at-once', '--plan-share', '--until', '--host', '--issue', '--agent', '--prompt']);

/** Each flag's values in order, or undefined for one this command doesn't take. */
function flagsOf(args: readonly string[]): Map<string, string[]> | undefined {
  const flags = new Map<string, string[]>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--json') continue;
    const value = args[i + 1];
    if (!FLAGS.has(a) || value === undefined) return undefined;
    if (flags.has(a) && !REPEATED.has(a)) return undefined;
    flags.set(a, [...(flags.get(a) ?? []), value]);
    i++;
  }
  return flags;
}
const pairs = (values: string[] | undefined): Record<string, string> | undefined => {
  if (!values) return undefined;
  const out: Record<string, string> = {};
  for (const v of values) {
    const at = v.indexOf('=');
    if (at < 1) return undefined;
    out[v.slice(0, at)] = v.slice(at + 1);
  }
  return out;
};

export const toApprove = (r: Record<string, unknown>): string => `${visible(String(r.question))}\nNothing starts until you say yes: deep inbox answer ${String(r.ask)} allow`;

/** `deep start approve ...` or `deep start ...`: 0 asked or started, 1 refused, 2 a usage error, 3 no hub answered. */
export async function startCommand(args: readonly string[]): Promise<number> {
  const approving = args[0] === 'approve';
  const json = args.includes('--json');
  const flags = flagsOf(approving ? args.slice(1) : args);
  const one = (name: string): string | undefined => flags?.get(name)?.[0];
  const repo = one('--repo');
  let params: Obj | undefined;
  if (flags && repo) {
    if (approving) {
      const homes = pairs(flags.get('--home'));
      const modes = pairs(flags.get('--mode'));
      const until = one('--until');
      params = {
        repo: resolve(repo), issues: one('--issues')?.split(',').map(Number), agents: one('--agents')?.split(','),
        ...(homes ? { homes: Object.fromEntries(Object.entries(homes).map(([a, h]) => [a, resolve(h)])) } : {}), ...(modes ? { modes } : {}),
        at_once: Number(one('--at-once')), plan_share: Number(one('--plan-share')),
        ...(until ? { until: Date.parse(until) } : {}), ...(flags.has('--host') ? { hosts: flags.get('--host') } : {}),
      };
      if ((flags.has('--home') && !homes) || (flags.has('--mode') && !modes) || (until && Number.isNaN(Date.parse(until)))) params = undefined;
    } else if (one('--issue') && one('--agent') && one('--prompt')) {
      params = { repo: resolve(repo), issue: Number(one('--issue')), agent: one('--agent'), prompt: one('--prompt'), ...(one('--mode') ? { mode: one('--mode') } : {}) };
    }
  }
  if (!params) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  let reply: Reply;
  try {
    const { path: socket, token } = hubControl();
    reply = await call(socket, token, approving ? 'start.approve' : 'start.session', params, { pid: process.pid, start: (await startOf(process.pid)) ?? '' });
  } catch (error) {
    return notAnswered(error);
  }
  if ('error' in reply) {
    process.stderr.write(`${reply.error.remediation}\n`);
    return ['type', 'required', 'enum', 'not_found'].includes(reply.error.code) ? 2 : UNDECIDED_CODES.has(reply.error.code) ? 3 : 1;
  }
  const r = reply.result;
  if (json) process.stdout.write(`${JSON.stringify(r)}\n`);
  if (approving) {
    if (!json) process.stdout.write(`${toApprove(r)}\n`);
    return 0;
  }
  if (r.status !== 'started') {
    if (!json) process.stderr.write(`Refused (${String(r.bound)}): ${String(r.reason)}\n`);
    // No run you approved covers it: its approval isn't decided, which the exit table reads as 3 (#1812).
    return r.bound === 'approval' ? 3 : 1;
  }
  if (!json) {
    const sandbox = r.sandbox as { sandboxed: boolean; walls: Record<string, boolean> };
    const held = Object.entries(sandbox.walls).filter(([, v]) => v).map(([k]) => k);
    process.stdout.write(`Started ${String(r.agent)} ${String(r.version)} as ${String(r.run)} in ${String(r.worktree)} on ${String(r.branch)}, mode ${String(r.mode)}; ${sandbox.sandboxed ? `its own sandbox holds ${held.join(', ') || 'nothing'}` : 'it has no sandbox of its own'}\n`);
  }
  return 0;
}
