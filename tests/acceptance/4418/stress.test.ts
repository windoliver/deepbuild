import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEEP_HOOK, childEnv, cleanup, hookPayload, makeHome, needsBuilds, newSession, own, pointHooksAt, pointsOf, recorded, rootOf, spawnHub, spoolOf,
  spooledRequest, startHub, stopHub, tempDir, until, within, type Row, type Session,
} from './hub.ts';

const AC = '#4418.893d3ed7';
const WRITERS = 100;
const BASE_NS = 1_760_013_451_000_000_000n;
const stampOf = (i: number) => (BASE_NS + BigInt(i) * 1000n).toString();
const PAUSES = 2;
const RESUMED_PER_LIVE_HOOK = 4;

afterEach(cleanup, 60_000);

interface Written { code: number | null; signal: NodeJS.Signals | null; stderr: string }
interface Writer { pid: number; pauses: number; stopped: boolean; closed: boolean; written: Promise<Written> }
function slowDeepHook(home: string, s: Session, i: number): Writer {
  const child = spawn(DEEP_HOOK, ['claude-code', 'PreToolUse'], { cwd: s.cwd, env: childEnv(home, { DEEP_HOOK_TEST_CLOCK_NS: stampOf(i) }), stdio: ['pipe', 'ignore', 'pipe'] });
  own(child);
  const writer: Writer = { pid: child.pid!, pauses: PAUSES, stopped: false, closed: false, written: Promise.resolve({ code: null, signal: null, stderr: '' }) };
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  child.once('spawn', () => pause(writer));
  writer.written = new Promise((done) => child.on('close', (code, signal) => { writer.closed = true; done({ code, signal, stderr }); }));
  child.stdin.on('error', () => undefined);
  child.stdin.end(JSON.stringify(hookPayload(s, 'PreToolUse', { tool_input: { command: `echo ${i}` } })));
  return writer;
}

function pause(writer: Writer): void {
  if (writer.closed || writer.pauses === 0) return;
  try { process.kill(writer.pid, 'SIGSTOP'); } catch { return; }
  writer.pauses--;
  writer.stopped = true;
}

function resume(writer: Writer): void {
  try { process.kill(writer.pid, 'SIGCONT'); } catch { }
  writer.stopped = false;
}

function paceWriters(writers: Writer[]): void {
  const stopped = writers.filter((w) => w.stopped && !w.closed).sort(() => Math.random() - 0.5);
  for (const w of writers) if (!w.stopped && !w.closed && Math.random() < 0.5) pause(w);
  for (const w of stopped.slice(0, RESUMED_PER_LIVE_HOOK)) resume(w);
}

function liveHook(home: string, s: Session): Promise<void> {
  return new Promise((done) => {
    const child = spawn(DEEP_HOOK, ['claude-code', 'SessionStart'], { cwd: s.cwd, env: childEnv(home), stdio: ['pipe', 'ignore', 'ignore'] });
    void own(child).then(done);
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(hookPayload(s, 'SessionStart', { source: 'resume' })));
  });
}

const timesRecorded = (rows: Row[], seq: string) => {
  const kinds = new Map<string, number>();
  for (const r of rows) if (r.seq === seq) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
  return Math.max(0, ...kinds.values());
};

describe(`${AC} spooling writers and a hub replaying at the same time lose no event`, () => {
  it(`${AC} ${WRITERS} slow, delayed deep-hook writers spool while a running hub replays the spool: all ${WRITERS} events are recorded, each once`, async () => {
    needsBuilds();
    const home = makeHome();
    const s = newSession(home);
    pointHooksAt(home, join(tempDir(), 'no-hub.sock'));
    const hub = await startHub(home);
    const driverHome = makeHome();
    const driver = newSession(driverHome);
    pointHooksAt(driverHome, join(rootOf(home), 'hub.sock'));
    const writers = Array.from({ length: WRITERS }, (_, k) => slowDeepHook(home, s, k + 1));
    while (writers.some((w) => !w.closed)) {
      await liveHook(driverHome, driver);
      paceWriters(writers);
    }
    const written = await Promise.all(writers.map((w) => w.written));
    const failed = written.map((w, k) => ({ ...w, k: k + 1 })).filter((w) => w.code !== 0);
    expect(failed.map((w) => `writer ${w.k}: exit ${w.code} ${w.signal ?? ''} ${w.stderr.slice(0, 200)}`), 'every writer exited 0').toEqual([]);
    const wanted = Array.from({ length: WRITERS }, (_, k) => stampOf(k + 1));
    await until(() => {
      const seen = recorded(home);
      return wanted.every((seq) => timesRecorded(seen, seq) >= 1);
    }, [rootOf(home)], 90_000);
    await stopHub(hub);
    const rows: Row[] = recorded(home);
    const lost = wanted.filter((seq) => timesRecorded(rows, seq) === 0);
    const twice = wanted.filter((seq) => timesRecorded(rows, seq) > 1);
    const left = existsSync(spoolOf(home)) ? readdirSync(spoolOf(home)) : [];
    expect(lost, `events lost of ${WRITERS} (spool folder still holds ${JSON.stringify(left)})`).toEqual([]);
    expect(twice, 'events recorded more than once').toEqual([]);
  }, 600_000);

  it(`${AC} a writer holding the old spool file's fd writes its line after the hub has read the moved file: the hub still records it, once, so a hub that renames, reads once and removes fails`, async () => {
    needsBuilds();
    const home = makeHome();
    const s = newSession(home);
    const early = Array.from({ length: 300 }, (_, k) => spooledRequest(s, 'PreToolUse', { tool_input: { command: `echo early ${k}` } }));
    const late = spooledRequest(s, 'PreToolUse', { tool_input: { command: 'echo late' } });
    const live = join(spoolOf(home), 'spool.jsonl');
    writeFileSync(live, early.map((e) => e.line).join(''), { mode: 0o600 });
    const fd = openSync(live, 'a');
    const points = join(tempDir(), 'points.jsonl');
    const hub = spawnHub(home, { vfs: { points } });
    const read = await until(() => pointsOf(points).some((pt) => pt.kind === 'spool_read'), [dirname(points)], 60_000);
    writeSync(fd, late.line);
    closeSync(fd);
    expect(read, `precondition: the hub read the spool (a spool_read point) within 60 s; stderr ${hub.stderr().slice(0, 1000)}`).toBe(true);
    expect(await within(hub.ready, 120_000), `the hub started: ${hub.stderr().slice(0, 1000)}`).toBe(true);
    const drainedAndRecorded = (ids: string[]) => until(() => {
      if (readdirSync(spoolOf(home)).some((f) => !f.startsWith('.'))) return false;
      const seen = recorded(home);
      return ids.every((id) => seen.some((r) => r.id === id));
    }, [spoolOf(home), rootOf(home)], 30_000);
    await drainedAndRecorded(early.map((e) => e.id));
    await stopHub(hub);
    const again = await startHub(home);
    await drainedAndRecorded([...early, late].map((e) => e.id));
    await stopHub(again);
    const rows = recorded(home);
    const lostEarly = early.filter((e) => rows.filter((r) => r.id === e.id).length !== 1).map((e) => e.id);
    expect(lostEarly, 'each of the 300 lines spooled before the replay is recorded once').toEqual([]);
    expect(rows.filter((r) => r.id === late.id).length, `the line written through the old fd after the hub read the moved file (${late.id}) is recorded once`).toBe(1);
  }, 600_000);
});
