import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { Pushes } from '../../../packages/hub/src/pushes.ts';

export type Obj = Record<string, unknown>;
export interface Pushed { sub: string; frame: Obj }

export const BOUND_MS = 15_000;
export const TEST_MS = 30_000;

function arrivals() {
  const looks = new Set<() => void>();
  const until = (found: () => boolean): Promise<boolean> => new Promise<boolean>((done) => {
    let bound: NodeJS.Timeout | undefined;
    const look = () => {
      if (!found()) return;
      looks.delete(look);
      clearTimeout(bound);
      done(true);
    };
    bound = setTimeout(() => { looks.delete(look); done(false); }, BOUND_MS); // deadline: the issue's test gives each push 15 s; a program that sends none fails at the assertion after it instead of hanging
    looks.add(look);
    look();
  });
  return { until, arrived: () => { for (const look of [...looks]) look(); } };
}

export interface Stand { pushes: Pushes; pushed: Pushed[]; until: (found: () => boolean) => Promise<boolean> }

export function stand(model: () => Obj, read: string[], run: string[] = []): Stand {
  const pushed: Pushed[] = [];
  const { until, arrived } = arrivals();
  const pushes = new Pushes({
    agents: model, watched: () => ({ read, run }), cells: async () => ({}), played: () => undefined, feed: () => 0,
    push: (sub, json) => { pushed.push({ sub, frame: JSON.parse(json) as Obj }); arrived(); },
  });
  return { pushes, pushed, until };
}

export const servers = (file: string) => (): Obj => ({ servers: existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')) as Obj) : [] });

export const frame = (sub: string, agents: Obj): Pushed => ({ sub, frame: { agents } });

export function steps(hub: Stand) {
  const want: Pushed[] = [];
  return async (what: string, change: () => void, ...next: Pushed[]): Promise<void> => {
    change();
    want.push(...next);
    const came = await hub.until(() => hub.pushed.length >= want.length);
    expect(hub.pushed, `${what}: ${came ? 'the pushes so far' : `no push within ${BOUND_MS / 1000} s of the change`}`).toEqual(want);
  };
}

export async function inFolder<T>(use: (dir: string) => Promise<T>): Promise<T> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5569-')));
  try {
    return await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
