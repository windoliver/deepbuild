import { spawn } from 'node:child_process';
import { existsSync, renameSync } from 'node:fs';
import { createConnection, createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  MINUTE, childEnv, cleanup, deep, makeHome, newSession, payload, readSettings, setup, sleep, startHub, stopHub, typedPrompt, type Hub,
} from '../acceptance/18/install/helpers.ts';

afterAll(cleanup, 60_000);

function hookCommand(home: string): { bin: string; args: string[] } {
  const settings = readSettings(home) as { hooks?: Record<string, { hooks?: { command?: string }[] }[]> };
  for (const group of settings.hooks?.UserPromptSubmit ?? []) {
    for (const h of group.hooks ?? []) {
      const m = /exec '([^']*deep-hook)' (\S+) (\S+)/.exec(h.command ?? '');
      if (m) return { bin: m[1]!, args: [m[2]!, m[3]!] };
    }
  }
  throw Error('BLOCKED: no deep-hook UserPromptSubmit entry in the settings');
}

interface Times { helloMs?: number; requestMs?: number; ackMs?: number; replyMs?: number; hookClosedMs?: number }

function relay(hub: Hub, clock: { t0: number; times: Times }): Promise<Server> {
  const real = join(hub.root, 'hub-real.sock');
  renameSync(hub.socket, real);
  const at = () => Math.round((performance.now() - clock.t0) * 10) / 10;
  const server = createServer((down) => {
    const up = createConnection(real);
    up.on('data', (d) => {
      const s = d.toString();
      if (clock.times.helloMs === undefined && s.includes('"hello"')) clock.times.helloMs = at();
      if (clock.times.ackMs === undefined && s.includes('"ack"')) clock.times.ackMs = at();
      if (clock.times.replyMs === undefined && /"exit"|"stdout"/.test(s)) clock.times.replyMs = at();
      if (!down.destroyed) down.write(d);
    });
    down.on('data', (d) => {
      if (clock.times.requestMs === undefined && d.toString().includes('"id"')) clock.times.requestMs = at();
      up.write(d);
    });
    down.on('close', () => { clock.times.hookClosedMs = at(); setTimeout(() => up.end(), 3000); });
    up.on('error', () => undefined);
    down.on('error', () => undefined);
  });
  return new Promise((resolve) => server.listen(hub.socket, () => resolve(server)));
}

function fire(home: string, input: string, clock: { t0: number; times: Times }): Promise<{ code: number | null; stdout: string; stderr: string; wallMs: number }> {
  const { bin, args } = hookCommand(home);
  return new Promise((resolve) => {
    clock.t0 = performance.now();
    clock.times = {};
    const child = spawn(bin, args, { env: childEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr, wallMs: Math.round(performance.now() - clock.t0) }));
    child.stdin.end(input);
  });
}

describe('measurement only, not an acceptance test: the hub read-to-ack time through a relay, steady and first after a hub restart', () => {
  it('records when the hub reads each request and when it acks, past the hook giving up', async () => {
    const { home } = makeHome();
    let hub: Hub = await startHub(home);
    await setup(home);
    const s = newSession(home);
    const input = (prompt: string) => { typedPrompt(s, prompt); return JSON.stringify(payload(s, 'UserPromptSubmit', { prompt })); };
    const clock = { t0: 0, times: {} as Times };
    const rows: object[] = [];
    const one = async (label: string, prompt: string) => {
      const r = await fire(home, input(prompt), clock);
      await sleep(3500);
      const row = { label, ...clock.times, wallMs: r.wallMs, spooled: /spooled/.test(r.stderr), stdoutBytes: r.stdout.length, socketKept: existsSync(join(hub.root, 'hub-real.sock')) };
      console.log(`RELAY ${JSON.stringify(row)}`);
      rows.push(row);
    };
    for (let i = 0; i < 10; i++) {
      await stopHub(hub);
      hub = await startHub(home, { clock: Date.now() + 10 * MINUTE });
      const server = await relay(hub, clock);
      await deep(home, ['inbox', '--json']);
      await one('first-after-restart', `restart ${i}`);
      await one('second-after-restart', `restart second ${i}`);
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await stopHub(hub);
    expect(rows.length).toBe(20);
  }, 900_000);
});
