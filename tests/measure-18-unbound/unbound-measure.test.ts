import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, it } from 'vitest';
import {
  builtOrBlocked, Claude, cleanup, control, REPO, setStopTimeout, setUp, startHub, stopHub, type Hub, type HookRun, type World, makeWorld,
} from '../acceptance/18-redraft-stophold/helpers.ts';

const covered = (): string => (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
const t0 = Date.now();
let w: World;
const redact = (text: string): string => [w?.home, w?.tmp, homedir()].filter(Boolean).reduce((s, p) => s.split(p as string).join('~'), text);
const print = (label: string, value: unknown): void => {
  console.log(`MEASURE ${JSON.stringify({ label, ms: Date.now() - t0, at: new Date().toISOString(), load: load(), value: JSON.parse(redact(JSON.stringify(value ?? null))) })}`);
};
const load = (): string => { try { return readFileSync('/proc/loadavg', 'utf8').trim(); } catch { return 'unread'; } };
const spool = (): unknown => {
  const dir = join(w.root, 'spool');
  if (!existsSync(dir)) return 'no spool folder';
  return readdirSync(dir).map((name) => {
    const p = join(dir, name);
    return statSync(p).isFile() ? { name, bytes: statSync(p).size, head: readFileSync(p, 'utf8').slice(0, 1500) } : { name, folder: true };
  });
};
const children = (pid: number): unknown => {
  try {
    return readdirSync('/proc').filter((d) => /^\d+$/.test(d)).flatMap((d) => {
      try {
        const stat = readFileSync(`/proc/${d}/stat`, 'utf8');
        const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
        if (Number(fields[1]) !== pid) return [];
        return [{ pid: Number(d), ppid: pid, start: fields[19], cmd: readFileSync(`/proc/${d}/cmdline`, 'utf8').split('\0').join(' ').slice(0, 300) }];
      } catch { return []; }
    });
  } catch { return 'unread'; }
};
const runs = (r: HookRun[]): unknown => r.map((x) => ({ command: x.command.slice(-120), code: x.code, signal: x.signal, timedOut: x.timedOut, reply: x.reply, stdout: x.stdout.slice(0, 800), stderr: x.stderr.slice(0, 1500) }));
const ledger = async (session: string): Promise<unknown> => {
  try {
    const { DatabaseSync } = await import('node:sqlite') as unknown as { DatabaseSync: new (p: string, o: { readOnly: boolean }) => { prepare(q: string): { all(...a: unknown[]): Record<string, unknown>[] }; close(): void } };
    const db = new DatabaseSync(join(w.root, 'ledger.db'), { readOnly: true });
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all().map((t) => String(t['name']));
    const out: Record<string, unknown> = { tables };
    for (const name of tables) {
      const cols = db.prepare(`PRAGMA table_info("${name}")`).all().map((c) => String(c['name']));
      const hit = cols.find((c) => c === 'session' || c === 'session_id' || (name === 'sessions' && c === 'id'));
      if (hit) out[name] = db.prepare(`SELECT * FROM "${name}" WHERE "${hit}" = ? LIMIT 40`).all(session).map((row) => JSON.stringify(row).slice(0, 600));
    }
    db.close();
    return out;
  } catch (error) { return `ledger unread: ${error instanceof Error ? error.message : String(error)}`; }
};
const step = async <T>(label: string, work: () => Promise<T>, shown: (v: T) => unknown): Promise<T> => {
  const before = Date.now();
  print(`${label}: begins`, null);
  const value = await work();
  print(`${label}: ended after ${Date.now() - before} ms`, shown(value));
  print(`${label}: spool`, spool());
  return value;
};

const round = async (n: number): Promise<void> => {
  builtOrBlocked();
  w = makeWorld();
  await setUp(w);
  setStopTimeout(w, 60);
  const settings = JSON.parse(readFileSync(w.settings, 'utf8')) as { hooks?: Record<string, unknown> };
  print(`round ${n}: PreToolUse and UserPromptSubmit entries`, { PreToolUse: settings.hooks?.['PreToolUse'], UserPromptSubmit: settings.hooks?.['UserPromptSubmit'] });
  const hub: Hub = await startHub(w);
  print(`round ${n}: hub ready`, null);
  const claude = new Claude(w);
  const standIn = (claude as unknown as { child: { pid: number } }).child.pid;
  try {
    await step(`round ${n}: SessionStart`, () => claude.hook('SessionStart', { source: 'startup', model: 'claude-sonnet-5-6' }), runs);
    await step(`round ${n}: UserPromptSubmit`, () => claude.hook('UserPromptSubmit', { prompt: 'Make the banner a colour I like; ask me which before you change it.' }), runs);
    await step(`round ${n}: mcp initialize`, () => claude.mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: covered() } } }), (v) => v);
    await claude.mcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
    print(`round ${n}: the stand-in (${standIn}) and its children`, children(standIn));
    const args = {
      kind: 'choice', question: 'Which colour should the banner be?',
      options: [{ id: 'teal', label: 'Teal' }, { id: 'amber', label: 'Amber' }],
      recommended: null, steps: null, where: null, why: null, check: null, thread: null, subject: null,
    };
    const toolUse = `toolu_${claude.session.replaceAll('-', '').slice(0, 20)}`;
    await step(`round ${n}: PreToolUse deep_ask`, () => claude.hook('PreToolUse', { tool_name: 'mcp__deepbuild__deep_ask', tool_input: args, tool_use_id: toolUse }), runs);
    print(`round ${n}: ledger after PreToolUse`, await ledger(claude.session));
    const asked = await step(`round ${n}: deep_ask tools/call`, () => claude.mcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'deep_ask', arguments: args } }), (v) => v);
    await step(`round ${n}: PostToolUse deep_ask`, () => claude.hook('PostToolUse', { tool_name: 'mcp__deepbuild__deep_ask', tool_input: args, tool_use_id: toolUse, tool_response: asked['result'] ?? null }), runs);
    print(`round ${n}: health`, await control(hub, 'health'));
    print(`round ${n}: ledger at the end`, await ledger(claude.session));
    await claude.exit();
  } finally {
    print(`round ${n}: hub output`, hub.output().slice(-6000));
    await stopHub(hub);
  }
};

describe('measurement only, not an acceptance test: why the PreToolUse before deep_ask leaves no stamp, replaying the redraft\'s test 3 up to deep_ask', () => {
  afterAll(cleanup, 120_000);
  it('round 1 prints each hook, the spool, the ledger, the deep_ask reply and the load', () => round(1), 600_000);
  it('round 2 prints the same again', () => round(2), 600_000);
});
