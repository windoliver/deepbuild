import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type TestContext } from 'vitest';
import { CLI, ID, MINUTE, NODE, REPO, SECOND, cleanEnv, hubForHome, machine, mb, median, needBuilt, openMcp, ownPeak, reader, sleep, tempFolder, ulidAt, unfitForBudgets, within } from './helpers.ts';

const FEED_BYTES = 1_000_000_000;
const FEED_LIMIT = 64_000_000;
const TRANSCRIPT_BYTES = 100_000_000;
const GAINED_BYTES = 1_000_000;
const RISE_LIMIT = 64_000_000;
const CHUNK = Buffer.alloc(1024 * 1024, 0x61);

const transcripts = (await import(pathToFileURL(join(REPO, 'tests/acceptance/2365/probe/fixture.mjs')).href)) as { write(path: string, bytes: number): unknown; append(path: string, bytes: number): unknown };

test(`${ID.feeds} deep mcp fed 1 GB with no newline stays under 64 MB of physical footprint, its peak included, and answers a tools/list after it`, async (ctx: TestContext) => {
  needBuilt();
  const dir = tempFolder();
  const home = join(dir, 'h');
  mkdirSync(home);
  const mcp = await openMcp(NODE, [CLI, 'mcp'], dir, cleanEnv(home));
  let peak = null as number | null;
  const look = () => { const p = ownPeak(reader.readSinceStart(mcp.pid), mcp.pid); if (p !== null) peak = Math.max(peak ?? 0, p); };
  const sampler = setInterval(look, 250);
  let sent = 0;
  const started = Date.now();
  while (sent < FEED_BYTES && mcp.child.exitCode === null) {
    const chunk = CHUNK.subarray(0, Math.min(CHUNK.length, FEED_BYTES - sent));
    if (!mcp.child.stdin.write(chunk)) {
      await new Promise<void>((done) => {
        const go = () => { mcp.child.stdin.off('drain', go); mcp.child.off('exit', go); done(); };
        mcp.child.stdin.once('drain', go);
        mcp.child.once('exit', go);
      });
    }
    sent += chunk.length;
  }
  const fedMs = Date.now() - started;
  mcp.child.stdin.write('\n');
  const listed: { result?: { tools?: unknown[] }; error?: unknown } = mcp.child.exitCode === null ? await mcp.ask('tools/list', undefined, 5 * MINUTE).catch((error: Error) => ({ error: error.message })) : { error: `deep mcp exited ${mcp.child.exitCode}` };
  look();
  clearInterval(sampler);
  const shown = `fed ${mb(sent)} with no newline in ${(fedMs / SECOND).toFixed(1)} s; deep mcp ${mcp.pid} peaked at ${mb(peak)}; it said ${mcp.said().slice(-300)}`;
  console.log(`${ID.feeds} on ${machine()}: ${shown}`);
  const problem = unfitForBudgets();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): ${shown}`);
  expect(sent, `the whole of 1 GB went in: ${shown}`).toBe(FEED_BYTES);
  expect(Array.isArray(listed.result?.tools) && listed.result!.tools!.length > 0, `deep mcp answers the tools/list on the line after with its tools: ${JSON.stringify(listed).slice(0, 300)}; ${shown}`).toBe(true);
  expect(peak, `deep mcp's peak footprint can be read; one that cannot is missing, never 0: ${shown}`).not.toBeNull();
  expect(peak!, `deep mcp fed 1 GB with no newline peaked at ${mb(peak)}, ${mb(peak! - FEED_LIMIT)} over the limit of under ${mb(FEED_LIMIT)}: ${shown}`).toBeLessThan(FEED_LIMIT);
}, 30 * MINUTE);

interface Conn { call(method: string, params: object): Promise<{ result?: any; error?: unknown }>; close(): void }

function connectAs(socket: string, hello: object): Promise<Conn> {
  return within(new Promise<Conn>((resolve, reject) => {
    const sock = net.connect(socket);
    const waiting = new Map<string, (reply: { result?: any; error?: unknown }) => void>();
    let buffer = '';
    let n = 0;
    const conn: Conn = {
      call: (method, params) => within(new Promise<{ result?: any; error?: unknown }>((done) => {
        const id = `c${++n}`;
        waiting.set(id, done);
        sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      }), method, MINUTE),
      close: () => sock.destroy(),
    };
    sock.setEncoding('utf8');
    sock.on('error', reject);
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i)) as { hello?: unknown; role?: string; id?: string; error?: unknown; result?: unknown };
        buffer = buffer.slice(i + 1);
        if (line.hello) sock.write(`${JSON.stringify({ v: 1, ...hello })}\n`);
        else if (line.role) resolve(conn);
        else if (line.error && !line.id) reject(Error(JSON.stringify(line.error)));
        else if (line.id && waiting.has(line.id)) { waiting.get(line.id)!(line); waiting.delete(line.id); }
      }
    });
  }), 'the hub connection', MINUTE);
}

function hook(socket: string, request: object): Promise<{ exit?: number; error?: unknown }> {
  return within(new Promise<{ exit?: number; error?: unknown }>((resolve, reject) => {
    const sock = net.connect(socket);
    let buffer = '';
    sock.setEncoding('utf8');
    sock.on('error', reject);
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i)) as { hello?: unknown; exit?: number; error?: unknown };
        buffer = buffer.slice(i + 1);
        if (line.hello) sock.write(`${JSON.stringify(request)}\n`);
        else if ('exit' in line || 'error' in line) { sock.destroy(); resolve(line); }
      }
    });
  }), 'a hook', 5 * MINUTE);
}

const lettersOf = (id: string): string => id.replace(/^session:/, '').replace(/[^0-9A-Za-z]/g, '').toLowerCase();

function rssOf(pid: number): Promise<number | null> {
  return new Promise((done) => execFile('ps', ['-o', 'rss=', '-p', String(pid)], (error, stdout) => {
    const kib = Number(String(stdout).trim());
    done(!error && Number.isFinite(kib) && kib > 0 ? kib * 1024 : null);
  }));
}

test(`${ID.feeds} an archive pass over a 100 MB transcript that gained 1 MB raises the hub's resident memory by under 64 MB`, async (ctx: TestContext) => {
  needBuilt();
  const dir = tempFolder();
  const home = join(dir, 'h');
  const work = join(home, 'work');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  mkdirSync(work, { recursive: true });
  writeFileSync(join(home, 'confirm'), 'confirmed');
  const session = randomUUID();
  const project = join(home, '.claude', 'projects', work.replace(/[^A-Za-z0-9]/g, '-'));
  mkdirSync(project, { recursive: true });
  const transcript = join(project, `${session}.jsonl`);
  transcripts.write(transcript, TRANSCRIPT_BYTES);
  const env = cleanEnv(home);
  const hub = await hubForHome(home, work, env);
  const socket = join(root, 'hub.sock');
  const app = await connectAs(socket, { hello: 'app', token: readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim() });
  let seq = BigInt(Date.now()) * 1_000_000n;
  const fire = async (event: string, extra: object) => {
    const reply = await hook(socket, { v: 1, agent: 'claude-code', event, seq: String(seq += 1000n), id: ulidAt(Date.now()), pid: process.pid, ppid: process.pid, matched: [], payload: { session_id: session, transcript_path: transcript, cwd: work, hook_event_name: event, ...extra } });
    if (reply.error) throw Error(`BLOCKED: ${event}: ${JSON.stringify(reply.error)}`);
  };
  let after = 0;
  const copies: number[] = [];
  const readCopies = async () => {
    for (;;) {
      const { result } = await app.call('events.read', { after, limit: 10_000 });
      const events = (result?.events ?? []) as { kind: string; data?: { session?: string; source?: { size?: number } } }[];
      if (!events.length) return;
      after = result.log_pos;
      for (const e of events) if (e.kind === 'transcript.archived' && lettersOf(String(e.data?.session ?? '')) === lettersOf(session)) copies.push(Number(e.data?.source?.size));
    }
  };
  const copyPast = async (size: number, what: string) => {
    for (const t0 = Date.now(); Date.now() - t0 < 10 * MINUTE; await sleep(SECOND)) {
      await readCopies();
      const found = copies.find((s) => s > size);
      if (found !== undefined) return found;
    }
    throw Error(`BLOCKED: ${what}: no transcript.archived for session ${session} past ${size} bytes within 10 minutes`);
  };
  await fire('SessionStart', { source: 'resume' });
  const first = await copyPast(0, 'the pass at the hub\'s start');
  await sleep(10 * SECOND);
  const before: number[] = [];
  for (let i = 0; i < 5; i++) { const r = await rssOf(hub.pid!); if (r !== null) before.push(r); await sleep(200); }
  transcripts.append(transcript, GAINED_BYTES);
  let peak = null as number | null;
  let sampling = true;
  const sampler = (async () => { while (sampling) { const r = await rssOf(hub.pid!); if (r !== null) peak = Math.max(peak ?? 0, r); await sleep(50); } })();
  await fire('SessionEnd', { reason: 'other' });
  const second = await copyPast(first, 'the pass over what the transcript gained');
  await sleep(2 * SECOND);
  sampling = false;
  await sampler;
  app.close();
  const baseline = before.length ? median(before) : null;
  const shown = `the copy at the start held ${mb(first)}, the copy after it gained ${mb(second)}; the hub's resident memory was ${mb(baseline)} before and peaked at ${mb(peak)}`;
  console.log(`${ID.feeds} on ${machine()}: ${shown}`);
  const problem = unfitForBudgets();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): ${shown}`);
  expect([baseline, peak], `the hub's resident memory can be read before and during the pass; a reading that cannot be taken is missing, never 0: ${shown}`).not.toContain(null);
  const rise = peak! - baseline!;
  expect(second - first, `the second copy holds what the transcript gained: ${shown}`).toBeGreaterThanOrEqual(GAINED_BYTES);
  expect(rise, `the archive pass over a ${mb(first)} transcript that gained ${mb(second - first)} raised the hub's resident memory by ${mb(rise)}, ${mb(rise - RISE_LIMIT)} over the limit of under ${mb(RISE_LIMIT)}: ${shown}`).toBeLessThan(RISE_LIMIT);
}, 40 * MINUTE);
