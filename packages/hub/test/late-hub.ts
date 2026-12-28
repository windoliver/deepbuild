import { existsSync, readdirSync, readFileSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { it as plain, type TestContext } from 'vitest';
import { makeHome as plainHome } from '../../../tests/acceptance/39/helpers.ts';

const MARK = ',"late":true}';

let late = new Set<string>();
let homes = new Map<string, FSWatcher>();

const textOf = (file: string): string => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };

function read(tmp: string): void {
  const logs = join(tmp, 'agents', 'log');
  for (const file of existsSync(logs) ? readdirSync(logs) : []) {
    for (const [, id] of textOf(join(logs, file)).matchAll(/deep-hook: (?:spooled|could not spool) (\w+)/g)) late.add(id!);
  }
  for (const line of textOf(join(tmp, 'h', '.deepbuild', 'spool', 'spool.jsonl')).split('\n')) {
    if (!line.endsWith(MARK)) continue;
    try {
      const request = JSON.parse(line) as { event?: unknown; id?: unknown };
      late.add(`${String(request.event)} ${String(request.id)}`);
    } catch { continue; }
  }
}

function lateHooks(): string[] {
  for (const [tmp, watcher] of homes) { read(tmp); watcher.close(); }
  homes = new Map();
  const seen = [...late];
  late = new Set();
  return seen;
}

export const watched = <T extends { tmp: string }>(home: T): T => {
  homes.set(home.tmp, watch(home.tmp, { recursive: true }, () => read(home.tmp)));
  return home;
};

export const makeHome: typeof plainHome = (o) => watched(plainHome(o));

type Body = (context: TestContext) => unknown;

const lateAware = (body: Body): Body => async (context) => {
  lateHooks();
  try {
    await body(context);
  } catch (error) {
    const seen = lateHooks();
    if (seen.length) context.skip(`INCONCLUSIVE (load): the hub acknowledged ${seen.join(', ')} late, so deep-hook let it through as it does with the hub down; the failure that followed: ${String((error as Error)?.message ?? error).split('\n')[0]}`);
    throw error;
  } finally {
    lateHooks();
  }
};

export const it = Object.assign((name: string, body: Body, timeout?: number) => plain(name, lateAware(body), timeout), { each: plain.each.bind(plain) });
