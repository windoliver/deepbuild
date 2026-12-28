import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, it } from 'vitest';
import {
  Claude, allEvents, cleanup, forwarder, jsonLines, makeHome, newSession, payload, rootOf, setAddress, setTimeoutOf, setup, startHub, stopHoldEntry, stopHub, tag, typedPrompt,
  type Fired,
} from '../acceptance/18/install/helpers.ts';

const t0 = Date.now();
let hide: string[] = [];
const redact = (text: string): string => [...hide, homedir()].reduce((s, p) => s.split(p).join('~'), text);
const load = (): string => { try { return readFileSync('/proc/loadavg', 'utf8').trim(); } catch { return 'unread'; } };
const print = (label: string, value: unknown): void => {
  console.log(`MEASURE ${JSON.stringify({ label, ms: Date.now() - t0, at: new Date().toISOString(), load: load(), value: JSON.parse(redact(JSON.stringify(value ?? null))) })}`);
};
const runs = (f: Fired): unknown => [...f.ran, ...f.background].map((r) => ({ command: r.command.slice(-100), code: r.code, signal: r.signal, timedOut: r.timedOut, stdout: r.stdout.slice(0, 600), stderr: r.stderr.slice(0, 1200) }));
const spool = (root: string): unknown => {
  const dir = join(root, 'spool');
  if (!existsSync(dir)) return 'no spool folder';
  return readdirSync(dir).map((name) => (statSync(join(dir, name)).isFile() ? { name, bytes: statSync(join(dir, name)).size, head: readFileSync(join(dir, name), 'utf8').slice(0, 1200) } : { name, folder: true }));
};

const round = async (n: number): Promise<void> => {
  const { tmp, home } = makeHome();
  hide = [home, tmp];
  const first = await startHub(home);
  await setup(home);
  await stopHub(first);
  setTimeoutOf(home, stopHoldEntry, 60);
  const fwd = await forwarder(tmp, join(rootOf(home), 'hub.sock'));
  setAddress(home, fwd.path);
  const hub = await startHub(home);
  const claude = Claude.start(home);
  const s = newSession(home);
  print(`round ${n}: session`, { id: s.id, cwd: s.cwd, transcript: s.transcript, standIn: claude.pid });
  const traffic = (): unknown => ({
    up: jsonLines(fwd.upText()).map((l) => ({ id: l.id, event: l.event, session: l.payload?.session_id, tool: l.payload?.tool_name, late: l.late, ppid: l.ppid })),
    down: jsonLines(fwd.downText()).map((l) => JSON.stringify(l).slice(0, 300)),
  });
  try {
    const hook = async (label: string, event: string, extra = {}): Promise<void> => {
      const before = Date.now();
      const fired = await claude.hook(event, payload(s, event, extra));
      print(`round ${n}: ${label} after ${Date.now() - before} ms`, runs(fired));
      print(`round ${n}: spool after ${label}`, spool(rootOf(home)));
    };
    await hook('SessionStart', 'SessionStart');
    typedPrompt(s, 'Pick a header colour, then stop.');
    await hook('UserPromptSubmit', 'UserPromptSubmit', { prompt: 'Pick a header colour, then stop.' });
    await claude.initialize();
    print(`round ${n}: initialized`, null);
    const question = `Which header colour for ${tag(3)}?`;
    const before = Date.now();
    const reply = await claude.deepTool(s, 'deep_ask', { kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }], recommended: 'blue' }, 70_000)
      .catch((error: unknown) => ({ failed: error instanceof Error ? error.message : String(error) }));
    print(`round ${n}: deep_ask reply after ${Date.now() - before} ms`, reply);
    print(`round ${n}: spool after deep_ask`, spool(rootOf(home)));
    print(`round ${n}: hook traffic through the forwarder`, traffic());
    const events = await allEvents(hub);
    print(`round ${n}: events of the session`, events.filter((e) => e.session === s.id || e.kind.startsWith('ask.')).map((e) => ({ kind: e.kind, writer: e.writer, session: e.session, question: e.data?.question })));
    print(`round ${n}: event kinds`, [...new Set(events.map((e) => e.kind))]);
  } finally {
    print(`round ${n}: hub output`, hub.output().slice(-6000));
    await stopHub(hub);
    await fwd.close();
  }
};

describe('measurement only, not an acceptance test: why the first draft\'s deep_ask is never filed under its session, replaying its openAsk', () => {
  afterAll(cleanup, 120_000);
  it('round 1 prints each hook, the spool, the hook traffic, the deep_ask reply, the events and the load', () => round(1), 600_000);
  it('round 2 prints the same again', () => round(2), 600_000);
});
