import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, folder, type Hub, isObject, type JsonObject, removeFolders, runsStarted, short, startHub, watch, type Watch } from './hub.ts';

const COMMIT = '3914000000000000000000000000000000000000';
const FINISH_MS = 120_000;

let hub: Hub | undefined;
let seen: Watch | undefined;
let checkout = '';
let outsideDir = '';
let count = 0;

beforeAll(async () => {
  const home = folder();
  checkout = folder();
  outsideDir = folder();
  hub = await startHub(home, folder());
  seen = await watch(hub);
}, 240_000);

afterAll(async () => {
  seen?.close();
  await hub?.stop();
  removeFolders();
}, 60_000);

interface Attempt { reply: JsonObject; control: JsonObject; started: string[]; markers: string[] }

async function attempt(role: 'cli' | 'app', forbidden: (markers: string[]) => JsonObject): Promise<Attempt> {
  const n = ++count;
  const markers = [join(outsideDir, `${role}-${n}-outside`), join(checkout, `${role}-${n}-checkout`)];
  const base: JsonObject = { check: `check:3914-${role}-${n}`, claim: `claim:t3914r${role}${n}`, commit: COMMIT, cwd: checkout, argv: ['/bin/sh', '-c', 'exit 0'] };
  const conn = await client(hub!, role);
  try {
    const from = seen!.events.length;
    const reply = await conn.call('run.start', { ...base, ...forbidden(markers) });
    const control = await conn.call('run.start', base);
    const controlRun = isObject(control['result']) && typeof control['result']['run'] === 'string' ? control['result']['run'] : undefined;
    if (!controlRun) throw Error(`BLOCKED: run.start without command or outside started no run from a ${role} connection, so this hub can't show what it refuses: ${short(control)}`);
    const sneaked = isObject(reply['result']) && typeof reply['result']['run'] === 'string' ? reply['result']['run'] : undefined;
    if (sneaked) await seen!.finished(sneaked, FINISH_MS);
    if (!(await seen!.finished(controlRun, FINISH_MS))) throw Error(`BLOCKED: the plain run ${controlRun} never finished on the stream within ${FINISH_MS} ms`);
    const started = runsStarted(seen!.events.slice(from)).filter((run) => run !== controlRun);
    return { reply, control, started, markers: markers.filter((m) => existsSync(m)) };
  } finally {
    conn.close();
  }
}

const write = (markers: string[]): string => markers.map((m) => `printf x > '${m}'`).join('; ');

const CASES: [string, (markers: string[]) => JsonObject][] = [
  ['outside: true', (markers) => ({ argv: ['/bin/sh', '-c', write(markers)], outside: true })],
  ['an arbitrary command', (markers) => ({ command: write(markers) })],
  ['an arbitrary command and outside: true', (markers) => ({ command: write(markers), outside: true })],
];

describe('#3914.61a2f700 run.start over the hub socket refuses outside: true and an arbitrary command from cli and app connections', () => {
  for (const role of ['cli', 'app'] as const) {
    for (const [what, forbidden] of CASES) {
      it(`#3914.61a2f700 run.start with ${what} from a ${role} connection is refused, and no process spawns outside the sandbox`, async () => {
        const a = await attempt(role, forbidden);
        expect(a.reply['error'], `run.start with ${what} from ${role} is refused, while the same call without it started ${short(a.control['result'])}: got ${short(a.reply)}`).toBeDefined();
        expect(a.reply['result'], `the refused run.start names no run: ${short(a.reply)}`).toBeUndefined();
        expect(a.started, `no run but the plain one started on the record after run.start with ${what} from ${role}`).toEqual([]);
        expect(a.markers, `no process the refused run.start named wrote its marker, outside the sandbox or in the run's folder`).toEqual([]);
      }, 300_000);
    }
  }
});
