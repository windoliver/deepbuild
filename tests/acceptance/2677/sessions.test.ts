import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, test, type TestContext } from 'vitest';
import { CLI, ID, MINUTE, NODE, SECOND, alive, cleanEnv, emptyNode, endChild, hubForHome, machine, mb, median, openMcp, ownPeak, owned, reader, sleep, tempFolder, unfitForBudgets, within } from './helpers.ts';

const AGENT = fileURLToPath(new URL('./stand-in-agent.mjs', import.meta.url));
const IDLE_LIMIT = 16_500_000;
const OVER_EMPTY_LIMIT = 4_000_000;
const IDLE_PEAK_LIMIT = 19_000_000;
const PER_SESSION_LIMIT = 20_000_000;
const WAITER_LIMIT = 5_000_000;
const HOOK_PEAK_LIMIT = 6_000_000;
const RUNS = 5;
const SESSIONS = 30;
const SETTLE_MS = 6 * SECOND;
const OUTPUT_BYTES = 1024 * 1024;

interface Entry { command: string; args?: string[] }
interface Home { home: string; work: string; env: NodeJS.ProcessEnv; hubPid: number; servers: Record<'deepbuild' | 'deep-actions', Entry>; hooks: Record<string, string>; waiter: string }
interface Session { session: string; cwd: string; transcript: string; roots: { role: string; pid: number }[] }
interface Sum { sessions: number; bytes: number | null; rows: string[]; empty: number | null; hub: number | null }

async function setUpHome(): Promise<Home> {
  const dir = tempFolder();
  const home = join(dir, 'h');
  const work = join(home, 'work');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(work, { recursive: true });
  writeFileSync(join(home, 'confirm'), 'confirmed');
  const env = cleanEnv(home);
  const hub = await hubForHome(home, work, env);
  const setup = owned(spawn(NODE, [CLI, 'setup'], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] }));
  let setupSaid = '';
  setup.stdout.setEncoding('utf8').on('data', (d: string) => (setupSaid = (setupSaid + d).slice(-4000)));
  setup.stderr.setEncoding('utf8').on('data', (d: string) => (setupSaid = (setupSaid + d).slice(-4000)));
  const code = await within(new Promise<number | null>((done) => setup.once('close', (c) => done(c))), 'deep setup', 15 * MINUTE);
  if (code !== 0) throw Error(`BLOCKED: deep setup exited ${code}: ${setupSaid}`);
  const servers = (JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8')) as { mcpServers?: Record<string, Entry> }).mcpServers ?? {};
  const settings = JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8')) as { hooks?: Record<string, { hooks: { command: string; asyncRewake?: boolean }[] }[]> };
  const entries = (event: string) => (settings.hooks?.[event] ?? []).flatMap((group) => group.hooks);
  const hooks = Object.fromEntries(['SessionStart', 'UserPromptSubmit', 'Stop', 'PostToolUse'].map((event) => [event, entries(event).find((h) => !h.asyncRewake)?.command ?? '']));
  const waiter = entries('Stop').find((h) => h.asyncRewake)?.command ?? '';
  const missing = [...Object.entries(hooks).filter(([, command]) => !command).map(([event]) => `the ${event} hook`), ...(waiter ? [] : ['the waiter']), ...['deepbuild', 'deep-actions'].filter((name) => typeof servers[name]?.command !== 'string')];
  if (missing.length) throw Error(`BLOCKED: deep setup wrote no ${missing.join(', ')} for Claude Code`);
  return { home, work, env, hubPid: hub.pid!, servers: { deepbuild: servers.deepbuild!, 'deep-actions': servers['deep-actions']! }, hooks, waiter };
}

let homeOnce: Promise<Home> | undefined;
const setHome = (): Promise<Home> => (homeOnce ??= setUpHome());

async function openSession(h: Home, n: number): Promise<Session> {
  const session = randomUUID();
  const cwd = join(h.home, `work-${n}`);
  mkdirSync(cwd);
  const project = join(h.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
  mkdirSync(project, { recursive: true });
  const transcript = join(project, `${session}.jsonl`);
  const spec = { session, transcript, cwd, servers: h.servers, hooks: h.hooks, waiter: h.waiter };
  const agent = owned(spawn(NODE, [AGENT, JSON.stringify(spec)], { cwd, env: h.env, stdio: ['pipe', 'pipe', 'pipe'] }));
  let said = '';
  agent.stderr.setEncoding('utf8').on('data', (d: string) => (said = (said + d).slice(-4000)));
  const ready = await within(new Promise<Record<string, number> | undefined>((done) => {
    createInterface({ input: agent.stdout }).on('line', (text) => {
      try { done((JSON.parse(text) as { ready?: Record<string, number> }).ready); } catch { return; }
    });
    agent.once('exit', () => done(undefined));
  }), `session ${n}`, 10 * MINUTE);
  if (!ready) throw Error(`BLOCKED: session ${n} did not open: ${said}`);
  const roles: Record<string, string> = { deepbuild: 'deep mcp', 'deep-actions': 'deep mcp actions', waiter: 'waiter' };
  return { session, cwd, transcript, roots: Object.entries(ready).map(([name, pid]) => ({ role: roles[name] ?? name, pid })) };
}

function sumOwn(open: Session[], empty: number, hubPid: number): Sum {
  const rows: string[] = [];
  let bytes: number | null = 0;
  for (const [i, s] of open.entries()) {
    for (const root of s.roots) {
      const read = reader.readSinceStart(root.pid).total.footprintBytes;
      const blank = reader.readSinceStart(empty).total.footprintBytes;
      rows.push(`session ${i + 1} ${root.role} ${root.pid}: ${mb(read)} (a Node process that loads nothing: ${mb(blank)})`);
      bytes = bytes === null || read === null ? null : bytes + read;
    }
  }
  return { sessions: open.length, bytes, rows, empty: reader.readSinceStart(empty).total.footprintBytes, hub: reader.readSinceStart(hubPid).total.footprintBytes };
}

interface Attached { one: Sum; all: Sum; open: Session[]; home: Home }
let attachedOnce: Promise<Attached> | undefined;
const attachThirty = (): Promise<Attached> => (attachedOnce ??= (async () => {
  const h = await setHome();
  const empty = emptyNode(h.work, h.env).pid!;
  const open = [await openSession(h, 1)];
  await sleep(SETTLE_MS);
  const one = sumOwn(open, empty, h.hubPid);
  while (open.length < SESSIONS) {
    const batch = Math.min(5, SESSIONS - open.length);
    open.push(...(await Promise.all(Array.from({ length: batch }, (_, i) => openSession(h, open.length + i + 1)))));
  }
  await sleep(SETTLE_MS);
  return { one, all: sumOwn(open, empty, h.hubPid), open, home: h };
})());

interface Idle { pid: number; tools: number; footprint: number | null; peak: number | null; empty: number | null }

async function idleDeepMcp(h: Home): Promise<Idle> {
  const mcp = await openMcp(NODE, [CLI, 'mcp'], h.work, h.env);
  const empty = emptyNode(h.work, h.env);
  await sleep(SETTLE_MS);
  const own = reader.readSinceStart(mcp.pid);
  const blank = reader.readSinceStart(empty.pid!);
  mcp.child.stdin.end();
  await endChild(mcp.child);
  await endChild(empty);
  return { pid: mcp.pid, tools: mcp.tools, footprint: own.total.footprintBytes, peak: ownPeak(own, mcp.pid), empty: blank.total.footprintBytes };
}

const idleShown = (r: Idle, i: number) => `run ${i + 1}: deep mcp ${r.pid} (${r.tools} tools listed) ${mb(r.footprint)}, peak ${mb(r.peak)}; a Node process that loads nothing ${mb(r.empty)}`;

test(`${ID.sessions} an idle deep mcp, after initialize and tools/list, holds at most 16.5 MB, at most 4 MB more than a Node process that loads nothing, and peaks at most 19 MB, at the median of five runs`, async (ctx: TestContext) => {
  const h = await setHome();
  const runs: Idle[] = [];
  for (let i = 0; i < RUNS; i++) runs.push(await idleDeepMcp(h));
  console.log(`${ID.sessions} idle deep mcp (${NODE} ${CLI} mcp) on ${machine()}:\n${runs.map(idleShown).join('\n')}`);
  const problem = unfitForBudgets();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): ${runs.map(idleShown).join('; ')}`);
  expect(runs.filter((r) => r.tools === 0).map(idleShown), 'deep mcp lists its tools after initialize in every run').toEqual([]);
  expect(runs.filter((r) => r.footprint === null || r.peak === null || r.empty === null).map(idleShown), 'every reading is taken; one that cannot be is missing, never 0').toEqual([]);
  const held = median(runs.map((r) => r.footprint!));
  const over = median(runs.map((r) => r.footprint! - r.empty!));
  const peak = median(runs.map((r) => r.peak!));
  const all = runs.map(idleShown).join('; ');
  expect(held, `an idle deep mcp holds ${mb(held)} at the median, ${mb(held - IDLE_LIMIT)} over the limit of ${mb(IDLE_LIMIT)}: ${all}`).toBeLessThanOrEqual(IDLE_LIMIT);
  expect(over, `an idle deep mcp holds ${mb(over)} more than a Node process that loads nothing at the median, ${mb(over - OVER_EMPTY_LIMIT)} past the ${mb(OVER_EMPTY_LIMIT)} allowed: ${all}`).toBeLessThanOrEqual(OVER_EMPTY_LIMIT);
  expect(peak, `an idle deep mcp peaks at ${mb(peak)} at the median, ${mb(peak - IDLE_PEAK_LIMIT)} over the limit of ${mb(IDLE_PEAK_LIMIT)}: ${all}`).toBeLessThanOrEqual(IDLE_PEAK_LIMIT);
}, 40 * MINUTE);

test(`${ID.sessions} with 30 sessions attached at once, each session past the first adds under 20 MB to the summed footprint of its own processes, the deep mcp, deep mcp actions and waiter deep setup writes for it`, async (ctx: TestContext) => {
  const { one, all } = await attachThirty();
  console.log(`${ID.sessions} on ${machine()}, one session (hub ${mb(one.hub)}):\n${one.rows.join('\n')}\nthirty sessions (hub ${mb(all.hub)}):\n${all.rows.join('\n')}`);
  const problem = unfitForBudgets();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): one session ${mb(one.bytes)}, thirty ${mb(all.bytes)}`);
  expect([one.bytes, all.bytes], 'every process of every session can be read; one that cannot is missing, never 0').not.toContain(null);
  const added = (all.bytes! - one.bytes!) / (SESSIONS - 1);
  expect(added, `each session past the first added ${mb(added)} to its own processes' summed footprint (${mb(one.bytes)} with one session, ${mb(all.bytes)} with ${SESSIONS}), ${mb(added - PER_SESSION_LIMIT)} over the limit of under ${mb(PER_SESSION_LIMIT)}`).toBeLessThan(PER_SESSION_LIMIT);
}, 60 * MINUTE);

test(`${ID.waiter} a waiter holds under 5 MB while it waits, read for each of 30 sessions attached at once`, async (ctx: TestContext) => {
  const { open } = await attachThirty();
  const waiters = open.flatMap((s, i) => s.roots.filter((r) => r.role === 'waiter').map((r) => ({ session: i + 1, pid: r.pid, waiting: alive(r.pid), bytes: reader.readSinceStart(r.pid).total.footprintBytes })));
  const shown = waiters.map((w) => `session ${w.session} waiter ${w.pid}: ${w.waiting ? 'waiting' : 'gone'}, ${mb(w.bytes)}`);
  console.log(`${ID.waiter} on ${machine()}:\n${shown.join('\n')}`);
  const problem = unfitForBudgets();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): ${shown.join('; ')}`);
  expect(waiters.length, 'each of the 30 sessions has a waiter').toBe(SESSIONS);
  expect(waiters.filter((w) => !w.waiting || w.bytes === null).map((w) => w.pid), 'every waiter is still waiting and can be read; one that cannot is missing, never 0').toEqual([]);
  const most = Math.max(...waiters.map((w) => w.bytes!));
  expect(most, `the largest waiter holds ${mb(most)} while it waits, ${mb(most - WAITER_LIMIT)} over the limit of under ${mb(WAITER_LIMIT)}: ${shown.join('; ')}`).toBeLessThan(WAITER_LIMIT);
}, 60 * MINUTE);

function buildLog(bytes: number): string {
  const lines: string[] = [];
  let size = 0;
  for (let i = 0; size < bytes; i++) {
    const line = `[build ${String(i).padStart(6, '0')}] compiled src/module-${i % 977}.ts in ${(i * 7) % 90} ms\n`;
    lines.push(line);
    size += line.length;
  }
  return lines.join('').slice(0, bytes);
}

test(`${ID.waiter} deep-hook, run as deep setup writes it for PostToolUse, peaks under 6 MB for a call with 1 MiB of output, at the median of five runs`, async (ctx: TestContext) => {
  const { open, home } = await attachThirty();
  const s = open[0]!;
  const output = buildLog(OUTPUT_BYTES);
  const report = join(tempFolder(), 'time');
  const runs: { code: number | null; peak: number | null; said: string }[] = [];
  for (let i = 0; i < RUNS; i++) {
    const payload = JSON.stringify({ session_id: s.session, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: 'PostToolUse', permission_mode: 'default', tool_name: 'Bash', tool_input: { command: 'cat build.log', description: 'Show the build log' }, tool_use_id: `toolu_${randomUUID().replace(/-/g, '')}`, tool_response: { stdout: output, stderr: '', interrupted: false, isImage: false } });
    const ran = spawnSync('/usr/bin/time', ['-l', '-o', report, '/bin/sh', '-c', home.hooks.PostToolUse!], { cwd: s.cwd, env: home.env, input: payload, encoding: 'utf8', timeout: 2 * MINUTE, maxBuffer: 1 << 26 });
    let timed = '';
    try { timed = readFileSync(report, 'utf8'); } catch { timed = ''; }
    const peak = Number(/^\s*(\d+)\s+peak memory footprint\s*$/m.exec(timed)?.[1]);
    runs.push({ code: ran.status, peak: Number.isSafeInteger(peak) && peak > 0 ? peak : null, said: `${ran.stderr ?? ''}`.slice(-400) });
  }
  const shown = runs.map((r, i) => `run ${i + 1}: exit ${r.code}, peak ${mb(r.peak)}${r.code ? ` (${r.said})` : ''}`);
  console.log(`${ID.waiter} PostToolUse with ${OUTPUT_BYTES} bytes of output through \`${home.hooks.PostToolUse}\` on ${machine()}:\n${shown.join('\n')}`);
  const problem = unfitForBudgets();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): ${shown.join('; ')}`);
  expect(runs.filter((r) => r.code !== 0).length, `deep-hook answers the PostToolUse and exits 0: ${shown.join('; ')}`).toBe(0);
  expect(runs.filter((r) => r.peak === null).length, `/usr/bin/time -l reads deep-hook's peak footprint in every run; one it cannot read is missing, never 0: ${shown.join('; ')}`).toBe(0);
  const peak = median(runs.map((r) => r.peak!));
  expect(peak, `deep-hook peaked at ${mb(peak)} at the median for a PostToolUse with 1 MiB of output, ${mb(peak - HOOK_PEAK_LIMIT)} over the limit of under ${mb(HOOK_PEAK_LIMIT)}: ${shown.join('; ')}`).toBeLessThan(HOOK_PEAK_LIMIT);
}, 60 * MINUTE);
