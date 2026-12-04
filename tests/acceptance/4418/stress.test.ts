import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEEP_HOOK, childEnv, cleanup, hookPayload, makeHome, needsBuilds, newSession, own, pointHooksAt, pointsOf, recorded, rootOf, sleep, spawnHub, spoolOf,
  spooledRequest, startHub, stopHub, tempDir, type Row, type Session,
} from './hub.ts';

const AC = '#4418.893d3ed7';
const WRITERS = 100;
const BASE_NS = 1_760_013_451_000_000_000n;
const stampOf = (i: number) => (BASE_NS + BigInt(i) * 1000n).toString();
const between = (low: number, high: number) => low + Math.floor(Math.random() * (high - low));

afterEach(cleanup, 60_000);

interface Written { code: number | null; signal: NodeJS.Signals | null; stderr: string }
function slowDeepHook(home: string, s: Session, i: number): Promise<Written> {
  return new Promise((done) => {
    const child = spawn(DEEP_HOOK, ['claude-code', 'PreToolUse'], { cwd: s.cwd, env: childEnv(home, { DEEP_HOOK_TEST_CLOCK_NS: stampOf(i) }), stdio: ['pipe', 'ignore', 'pipe'] });
    own(child.pid);
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const pause = setTimeout(() => {
      try { process.kill(child.pid!, 'SIGSTOP'); } catch { }
      setTimeout(() => { try { process.kill(child.pid!, 'SIGCONT'); } catch { } }, between(50, 400));
    }, between(0, 15));
    child.on('close', (code, signal) => { clearTimeout(pause); done({ code, signal, stderr }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(hookPayload(s, 'PreToolUse', { tool_input: { command: `echo ${i}` } })));
  });
}

function liveHook(home: string, s: Session): Promise<void> {
  return new Promise((done) => {
    const child = spawn(DEEP_HOOK, ['claude-code', 'SessionStart'], { cwd: s.cwd, env: childEnv(home), stdio: ['pipe', 'ignore', 'ignore'] });
    own(child.pid);
    child.on('close', () => done());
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
    let writing = true;
    const drive = (async () => {
      while (writing) {
        await liveHook(driverHome, driver);
        await sleep(50);
      }
    })();
    const written = await Promise.all(Array.from({ length: WRITERS }, (_, k) => slowDeepHook(home, s, k + 1)));
    writing = false;
    await drive;
    const failed = written.map((w, k) => ({ ...w, k: k + 1 })).filter((w) => w.code !== 0);
    expect(failed.map((w) => `writer ${w.k}: exit ${w.code} ${w.signal ?? ''} ${w.stderr.slice(0, 200)}`), 'every writer exited 0').toEqual([]);
    const wanted = Array.from({ length: WRITERS }, (_, k) => stampOf(k + 1));
    let rows: Row[] = [];
    for (const deadline = Date.now() + 90_000; Date.now() < deadline; await sleep(500)) {
      rows = recorded(home);
      if (wanted.every((seq) => timesRecorded(rows, seq) >= 1)) break;
    }
    await stopHub(hub);
    rows = recorded(home);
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
    let read = false;
    for (const deadline = Date.now() + 60_000; Date.now() < deadline && !read; await sleep(2)) read = pointsOf(points).some((pt) => pt.kind === 'spool_read');
    writeSync(fd, late.line);
    closeSync(fd);
    expect(read, `precondition: the hub read the spool (a spool_read point) within 60 s; stderr ${hub.stderr().slice(0, 1000)}`).toBe(true);
    expect(await Promise.race([hub.ready, sleep(120_000).then(() => false)]), `the hub started: ${hub.stderr().slice(0, 1000)}`).toBe(true);
    for (const deadline = Date.now() + 30_000; Date.now() < deadline && readdirSync(spoolOf(home)).some((f) => !f.startsWith('.')); await sleep(100));
    await sleep(3000);
    await stopHub(hub);
    const again = await startHub(home);
    for (const deadline = Date.now() + 30_000; Date.now() < deadline && readdirSync(spoolOf(home)).some((f) => !f.startsWith('.')); await sleep(100));
    await sleep(3000);
    await stopHub(again);
    const rows = recorded(home);
    const lostEarly = early.filter((e) => rows.filter((r) => r.id === e.id).length !== 1).map((e) => e.id);
    expect(lostEarly, 'each of the 300 lines spooled before the replay is recorded once').toEqual([]);
    expect(rows.filter((r) => r.id === late.id).length, `the line written through the old fd after the hub read the moved file (${late.id}) is recorded once`).toBe(1);
  }, 600_000);
});
