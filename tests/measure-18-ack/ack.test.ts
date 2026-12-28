import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  MINUTE, childEnv, cleanup, deep, makeHome, newSession, payload, readSettings, setup, startHub, stopHub, tempDir, typedPrompt, type Hub,
} from '../acceptance/18/install/helpers.ts';

afterAll(cleanup, 60_000);

const STRACE = '/usr/bin/strace';

function hookCommand(home: string): { bin: string; args: string[] } {
  const settings = readSettings(home) as { hooks?: Record<string, { hooks?: { command?: string }[] }[]> };
  for (const group of settings.hooks?.UserPromptSubmit ?? []) {
    for (const h of group.hooks ?? []) {
      const m = /exec '([^']*deep-hook)' (\S+) (\S+)/.exec(h.command ?? '');
      if (m) return { bin: m[1]!, args: [m[2]!, m[3]!] };
    }
  }
  throw Error(`BLOCKED: no deep-hook UserPromptSubmit entry in the settings: ${JSON.stringify(settings.hooks?.UserPromptSubmit)}`);
}

interface Reading { label: string; traced: boolean; wallMs: number; code: number | null; spooled: boolean; stdoutBytes: number; connectMs?: number; writeMs?: number; ackMs?: number; exitMs?: number; stderr: string }

function fire(home: string, label: string, traced: boolean, input: string): Reading {
  const { bin, args } = hookCommand(home);
  const out = join(tempDir(), 'trace');
  const argv = traced ? [STRACE, '-f', '-ttt', '-s', '300', '-e', 'trace=execve,connect,write,sendto,read,recvfrom,exit_group', '-o', out, bin, ...args] : [bin, ...args];
  const t0 = performance.now();
  const r = spawnSync(argv[0]!, argv.slice(1), { input, env: childEnv(home), encoding: 'utf8', timeout: 30_000 });
  const wallMs = performance.now() - t0;
  const reading: Reading = { label, traced, wallMs, code: r.status, spooled: /spooled/.test(r.stderr ?? ''), stdoutBytes: (r.stdout ?? '').length, stderr: (r.stderr ?? '').slice(0, 300) };
  if (traced) {
    const lines = readFileSync(out, 'utf8').split('\n').filter(Boolean);
    rmSync(out, { force: true });
    const at = (line: string) => Number(/^\d+\s+(\d+\.\d+)/.exec(line)?.[1]);
    const exec = lines.find((l) => /execve\(/.test(l) && l.includes('deep-hook'));
    const start = exec === undefined ? NaN : at(exec);
    const ms = (line: string | undefined) => (line === undefined ? undefined : Math.round((at(line) - start) * 10_000) / 10);
    const connect = lines.find((l) => /connect\(.*hub\.sock/.test(l));
    const afterConnect = connect === undefined ? [] : lines.slice(lines.indexOf(connect) + 1);
    reading.connectMs = ms(connect);
    reading.writeMs = ms(afterConnect.find((l) => /(write|sendto)\(\d+, "\{/.test(l)));
    reading.ackMs = ms(afterConnect.find((l) => /(read|recvfrom)\(\d+, ".*\\"ack\\"/.test(l)));
    reading.exitMs = ms(lines.find((l) => /exit_group\(/.test(l)));
  }
  console.log(`MEASURE ${JSON.stringify(reading)}`);
  return reading;
}

describe('measurement only, not an acceptance test: deep-hook start to ack for UserPromptSubmit, steady and first after a hub restart', () => {
  it('records start, connect, request write, ack and exit times', async () => {
    const strace = spawnSync(STRACE, ['-V'], { encoding: 'utf8' });
    if (strace.status !== 0) throw Error('BLOCKED: no strace');
    const { home } = makeHome();
    let hub: Hub = await startHub(home);
    await setup(home);
    const s = newSession(home);
    const input = (prompt: string) => { typedPrompt(s, prompt); return JSON.stringify(payload(s, 'UserPromptSubmit', { prompt })); };
    const all: Reading[] = [];
    for (let i = 0; i < 10; i++) all.push(fire(home, 'steady-untraced', false, input(`steady ${i}`)));
    for (let i = 0; i < 10; i++) all.push(fire(home, 'steady-traced', true, input(`steady traced ${i}`)));
    for (let i = 0; i < 10; i++) {
      await stopHub(hub);
      hub = await startHub(home, { clock: Date.now() + 10 * MINUTE });
      await deep(home, ['inbox', '--json']);
      all.push(fire(home, 'first-after-restart-traced', true, input(`restart traced ${i}`)));
    }
    for (let i = 0; i < 10; i++) {
      await stopHub(hub);
      hub = await startHub(home, { clock: Date.now() + 10 * MINUTE });
      await deep(home, ['inbox', '--json']);
      all.push(fire(home, 'first-after-restart-untraced', false, input(`restart ${i}`)));
    }
    await stopHub(hub);
    const groups = [...new Set(all.map((r) => r.label))].map((label) => {
      const rs = all.filter((r) => r.label === label);
      const sorted = (k: keyof Reading) => rs.map((r) => r[k]).filter((v): v is number => typeof v === 'number').sort((a, b) => a - b);
      return { label, n: rs.length, spooled: rs.filter((r) => r.spooled).length, wallMs: sorted('wallMs').map(Math.round), ackMs: sorted('ackMs'), connectMs: sorted('connectMs') };
    });
    console.log(`SUMMARY ${JSON.stringify(groups)}`);
    expect(all.length).toBe(40);
  }, 900_000);
});
