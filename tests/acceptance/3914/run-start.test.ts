import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appears, cleanup, Conn, startHub, tokenOf, type Hub, type Line, type Role } from './helpers.ts';

let hub: Hub;
beforeAll(async () => { hub = await startHub(); }, 180_000); // deadline: a hub start on a loaded machine
afterAll(cleanup, 60_000); // deadline: stopping the hub by its PID

const writes = (path: string): string => `printf ran > '${path}'`;

const VARIANTS: [string, (command: string) => Line][] = [
  ['an arbitrary command', (command) => ({ command })],
  ['outside: true', () => ({ outside: true })],
  ['outside: true with an arbitrary command', (command) => ({ command, outside: true })],
];

const CASES = (['cli', 'app'] as Role[]).flatMap((role) => VARIANTS.map(([name, extra]) => [role, name, extra] as const));

describe('#3914.61a2f700 run.start with outside or an arbitrary command is refused and spawns nothing', () => {
  it.each(CASES)('#3914.61a2f700 a %s connection calling run.start with %s is refused and its command never runs', async (role, name, extra) => {
    const tag = randomBytes(6).toString('hex');
    const witness = join(hub.tmp, `witness-${role}-${tag}`);
    execFileSync('/bin/sh', ['-c', writes(witness)]);
    expect(existsSync(witness), `control: the command line itself writes its marker when a shell runs it (${witness})`).toBe(true);

    const work = join(hub.tmp, `work-${role}-${tag}`);
    mkdirSync(work);
    const marker = join(hub.tmp, `marker-${role}-${tag}`);
    const command = writes(marker);
    const params: Line = {
      check: 'marker', claim: `claim:DH3914${tag.toUpperCase()}`, commit: 'a'.repeat(40), argv: ['/bin/sh', '-c', command], cwd: work, ...extra(command),
    };

    const conn = await Conn.open(hub.socket);
    try {
      const hello = await conn.hello(role, tokenOf(hub));
      const served = hello?.role === role;
      if (role === 'cli') expect(served, `control: the cli hello with control.token is accepted: ${JSON.stringify(hello)}`).toBe(true);
      if (!served) expect(hello?.error, `the ${role} hello was neither accepted nor refused: ${JSON.stringify(hello)}`).toBeTruthy();
      const reply = await conn.call('run.start', params, served ? 60_000 : 5_000); // deadline: a refusal comes at once; a served start answers within a minute
      expect(reply !== undefined && 'result' in reply, `run.start with ${name} from a ${role} connection was served: ${JSON.stringify(reply)}`).toBe(false);
      if (served) {
        expect(reply, `run.start with ${name} from a ${role} connection got no reply at all`).toBeDefined();
        expect(typeof reply?.error?.code, `run.start with ${name} from a ${role} connection must be refused with an error code: ${JSON.stringify(reply)}`).toBe('string');
      }
    } finally {
      conn.close();
    }

    const live = await Conn.open(hub.socket);
    try {
      const hello = await live.hello('cli', tokenOf(hub));
      expect(hello?.role, `control: the hub still serves a cli connection: ${JSON.stringify(hello)}`).toBe('cli');
      const health = await live.call('hub.health', {}, 30_000); // deadline: health answers at once on a live hub
      expect(health !== undefined && 'result' in health, `control: hub.health is served after the refusal: ${JSON.stringify(health)}`).toBe(true);
    } finally {
      live.close();
    }

    expect(await appears(marker, 5_000), `run.start with ${name} from a ${role} connection ran its command: ${marker} was written`).toBe(false); // deadline: the time a spawned shell would take to write its marker
  }, 180_000); // deadline: one call, one health check and the marker's wait
});
