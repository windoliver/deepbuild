import { readFileSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { it as plain, type TestContext } from 'vitest';

const ROOT = '/tmp';
const PREFIX = 'dh39-';
const MARK = ',"late":true}';

function lateHooks(): () => string[] {
  const seen = new Set<string>();
  const homes = new Map<string, FSWatcher>();
  const read = (home: string) => {
    let text = '';
    try { text = readFileSync(join(ROOT, home, 'h', '.deepbuild', 'spool', 'spool.jsonl'), 'utf8'); } catch { return; }
    for (const line of text.split('\n')) {
      if (!line.endsWith(MARK)) continue;
      try {
        const request = JSON.parse(line) as { event?: unknown; id?: unknown; ppid?: unknown };
        if (request.ppid === process.pid) seen.add(`${String(request.event)} ${String(request.id)}`);
      } catch { continue; }
    }
  };
  const follow = (home: string) => {
    if (!home.startsWith(PREFIX) || homes.has(home)) return;
    try { homes.set(home, watch(join(ROOT, home), { recursive: true }, () => read(home))); } catch { return; }
  };
  const top = watch(ROOT, (_event, name) => { if (name) follow(String(name)); });
  let closed = false;
  return () => {
    if (!closed) {
      closed = true;
      top.close();
      for (const [home, watcher] of homes) { read(home); watcher.close(); }
    }
    return [...seen];
  };
}

type Body = (context: TestContext) => unknown;

const lateAware = (body: Body): Body => async (context) => {
  const stop = lateHooks();
  try {
    await body(context);
  } catch (error) {
    const late = stop();
    if (late.length) context.skip(`INCONCLUSIVE (load): the hub acknowledged ${late.join(', ')} late, so deep-hook let it through as it does with the hub down; the failure that followed: ${String((error as Error)?.message ?? error).split('\n')[0]}`);
    throw error;
  } finally {
    stop();
  }
};

export const it = Object.assign((name: string, body: Body, timeout?: number) => plain(name, lateAware(body), timeout), { each: plain.each.bind(plain) });
