import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, describe, expect, it } from 'vitest';
import { DEEP_HOOK, REPO, cleanup, newSession, spooledRequest, tempDir, ulid, type Session } from './hub.ts';

const AC = '#4418.893d3ed7';
const ROUNDS = 7;
const MARGIN_MS = 50;

afterAll(cleanup, 60_000);

interface Core { started(): Promise<void>; hook(drafts: unknown[], meta: unknown, writer: string): Promise<void>; stop(why: string): Promise<void> }

function sessionStartHook(core: Core, s: Session): Promise<void> {
  const ts = Date.now();
  const id = ulid(ts);
  const seq = String(BigInt(ts) * 1_000_000n);
  const meta = { id, seq, agent: 'claude-code', event: 'SessionStart', session: s.id, cwd: s.cwd, transcript: s.transcript, pid: process.pid, ppid: process.pid, matched: [], fields: { source: 'startup' } };
  const draft = { kind: 'session.start', v: 3, id, ts, seq, data: { agent: 'claude-code', worktree: s.cwd, branch: null, thread: s.id, loads: [] }, fill: 'loads' };
  return core.hook([draft], meta, 'hook');
}

async function timed(work: () => Promise<void>): Promise<number> {
  const at = performance.now();
  await work();
  return performance.now() - at;
}

describe(`${AC} the hub's replay waits on no fixed sleep`, () => {
  it(`${AC} a hook that finds one line spooled settles within ${MARGIN_MS} ms of a hook that finds none, the fastest of ${ROUNDS} each, so the replay holds no fixed 100 ms wait`, async () => {
    const built = join(REPO, 'packages/hub/dist/hub-runtime.js');
    if (!existsSync(built)) throw Error('BLOCKED: packages/hub/dist/hub-runtime.js is missing; build the hub first');
    if (!existsSync(DEEP_HOOK)) throw Error('BLOCKED: target/debug/deep-hook is missing, and a core starts only with it: cargo build -p deep-hook');
    const { createCore } = (await import(built)) as { createCore: (options: unknown, emit: () => void) => Core };
    const home = join(tempDir(), 'h');
    const root = join(home, '.deepbuild');
    const spool = join(root, 'spool');
    mkdirSync(spool, { recursive: true, mode: 0o700 });
    const before = { HOME: process.env.HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
    process.env.HOME = home;
    delete process.env.CLAUDE_CONFIG_DIR;
    const core = createCore({ root, clock: { start: Date.now(), real: Date.now() }, held: [] }, () => undefined);
    await core.started();
    try {
      const driver = newSession(home);
      for (let k = 0; k < 3; k++) await sessionStartHook(core, driver);
      const none: number[] = [];
      const one: number[] = [];
      for (let k = 0; k < ROUNDS; k++) {
        none.push(await timed(() => sessionStartHook(core, driver)));
        writeFileSync(join(spool, 'spool.jsonl'), spooledRequest(newSession(home), 'SessionStart').line, { mode: 0o600, flag: 'a' });
        one.push(await timed(() => sessionStartHook(core, driver)));
      }
      const fastest = (list: number[]) => Math.min(...list);
      const reading = `with one line spooled ${one.map((ms) => ms.toFixed(1)).join(', ')} ms; with none ${none.map((ms) => ms.toFixed(1)).join(', ')} ms; load ${loadavg().map((l) => l.toFixed(1)).join(' ')}`;
      expect(fastest(one) - fastest(none), reading).toBeLessThan(MARGIN_MS);
    } finally {
      await core.stop('test');
      process.env.HOME = before.HOME;
      if (before.CLAUDE_CONFIG_DIR !== undefined) process.env.CLAUDE_CONFIG_DIR = before.CLAUDE_CONFIG_DIR;
    }
  }, 300_000);
});
