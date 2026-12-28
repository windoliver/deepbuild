import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COLLECTOR, HUB_COLLECTION } from '../src/settle.js';
import { ulid } from '../src/wire.js';
import { hookLine, removeHome, send, session } from './hub.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const ACK_BUDGET_MS = 20;

async function slowestAckAfterReady(flags: readonly string[], window: number): Promise<{ slowest: number; at: number; sent: number }> {
  const home = realpathSync(mkdtempSync('/tmp/hub-ack-'));
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  const hub = spawn(process.execPath, [...flags, CLI, 'hub', 'run'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((ready, failed) => {
      hub.stdout.once('data', ready);
      hub.once('exit', () => failed(Error('the hub exited before it was ready')));
      setTimeout(() => failed(Error("the hub wasn't ready within 30 s")), 30_000).unref();
    });
    const readyAt = Date.now();
    const { payload } = session(home, '5a6b7c8d-1111-4222-8333-444455556666');
    const socket = join(home, '.deepbuild', 'hub.sock');
    let slowest = 0;
    let at = 0;
    let sent = 0;
    while (Date.now() - readyAt < window) {
      const started = Date.now();
      await send(socket, hookLine(ulid(started), 'PostToolUse', payload('PostToolUse', { tool_name: 'Read', tool_input: { file_path: '/tmp/x' }, tool_use_id: `toolu_${sent}`, tool_response: {} })));
      const took = Date.now() - started;
      sent += 1;
      if (took > slowest) { slowest = took; at = started - readyAt; }
    }
    return { slowest, at, sent };
  } finally {
    hub.kill('SIGTERM');
    await new Promise((gone) => { if (hub.exitCode !== null) gone(undefined); else hub.once('exit', gone); });
    removeHome(home);
  }
}

describe("a hook sent in the hub's first seconds after it reports ready", () => {
  it("is acknowledged within deep-hook's 20 ms when the hub runs as its login service starts it, with the collector", async () => {
    const reading = await slowestAckAfterReady([...HUB_COLLECTION, COLLECTOR], 1500);
    process.stdout.write(`with the collector: slowest ack ${reading.slowest} ms, ${reading.at} ms after ready, of ${reading.sent} hooks\n`);
    expect(reading.slowest, `the slowest acknowledgement came ${reading.at} ms after ready`).toBeLessThan(ACK_BUDGET_MS);
  }, 60_000);
  it("is acknowledged within deep-hook's 20 ms when the hub runs without the collector", async () => {
    const reading = await slowestAckAfterReady(HUB_COLLECTION, 1500);
    process.stdout.write(`without the collector: slowest ack ${reading.slowest} ms, ${reading.at} ms after ready, of ${reading.sent} hooks\n`);
    expect(reading.slowest, `the slowest acknowledgement came ${reading.at} ms after ready`).toBeLessThan(ACK_BUDGET_MS);
  }, 60_000);
});
