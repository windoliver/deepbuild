import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, expect, it } from 'vitest';
import { childEnv, CLI, cleanup, codexConfig, makeHome, NODE, onMac, own, run, shown, withCodex, type Home } from '../../../tests/acceptance/1998/helpers.ts';

afterAll(cleanup, 60_000);

interface Entry { command: string; args: string[] }

async function started(h: Home, entry: Entry, client: string): Promise<string[]> {
  const child = spawn(entry.command, entry.args, { cwd: h.work, env: childEnv(h), stdio: ['pipe', 'pipe', 'pipe'] });
  own(child.pid);
  const replies = createInterface({ input: child.stdout });
  const answered = (id: number) => new Promise<boolean>((resolve) => {
    replies.on('line', (l) => { try { if (JSON.parse(l).id === id) resolve(true); } catch { return; } });
    child.on('close', () => resolve(false));
  });
  const ask = (id: number, method: string, params: object) => { child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); return answered(id); };
  const opened = await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: client, version: '0' } }) && await ask(2, 'tools/list', {});
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' }).trim().split('\n').map((r) => r.trim().split(/\s+/, 3) as [string, string, string]);
  const tree = new Set([String(child.pid)]);
  for (let grew = true; grew;) { grew = false; for (const [pid, ppid] of rows) if (tree.has(ppid) && !tree.has(pid)) { tree.add(pid); grew = true; } }
  child.stdin.end();
  if (!opened) throw Error(`BLOCKED: ${entry.command} ${entry.args.join(' ')} didn't answer initialize and tools/list`);
  return rows.filter(([pid]) => tree.has(pid)).map(([pid, , comm]) => `${pid} ${comm}`);
}
const isNode = (program: string): boolean => /^node(\d|$)/.test(basename(program.split(' ')[1] ?? ''));

it('after deep setup, a scripted Claude Code session and a scripted Codex session hold no Node process for DeepBuild\'s servers', async () => {
  onMac();
  const h = makeHome();
  withCodex(h);
  const ran = await run(NODE, [CLI, 'setup'], { env: childEnv(h), cwd: h.tmp, timeoutMs: 600_000 });
  if (ran.code !== 0) throw Error(`BLOCKED: deep setup exited ${ran.code}: ${shown(ran)}`);
  const claude = JSON.parse(readFileSync(join(h.home, '.claude.json'), 'utf8')).mcpServers as Record<string, Entry>;
  const toml = readFileSync(codexConfig(h), 'utf8');
  const table = /^\[mcp_servers\.deep\]\n((?:(?!\[).*\n)*)/m.exec(toml)?.[1] ?? '';
  const codex = { command: JSON.parse(/^command = (.*)$/m.exec(table)?.[1] ?? '""'), args: JSON.parse(/^args = (.*)$/m.exec(table)?.[1] ?? '[]') } as Entry;
  const sessions: [string, string, Entry | undefined, string][] = [
    ['Claude Code', 'deepbuild', claude.deepbuild, 'claude-code'],
    ['Claude Code', 'deep-actions', claude['deep-actions'], 'claude-code'],
    ['Codex', 'deep', codex, 'codex-mcp-client'],
  ];
  for (const [agent, name, entry, client] of sessions) {
    expect(entry?.command, `setup wrote ${agent}'s ${name} entry`).toBeTruthy();
    const programs = await started(h, entry!, client);
    expect(programs.filter(isNode), `${agent}'s ${name} entry (${entry!.command} ${entry!.args.join(' ')}) starts Node`).toEqual([]);
  }
}, 900_000);
