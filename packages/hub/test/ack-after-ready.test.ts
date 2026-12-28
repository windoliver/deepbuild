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

async function acksAfterReady(count: number): Promise<number[]> {
  const home = realpathSync(mkdtempSync('/tmp/hub-ack-'));
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  const hub = spawn(process.execPath, [...HUB_COLLECTION, COLLECTOR, CLI, 'hub', 'run'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((ready, failed) => {
      hub.stdout.once('data', ready);
      hub.once('exit', () => failed(Error('the hub exited before it was ready')));
      setTimeout(() => failed(Error("the hub wasn't ready within 30 s")), 30_000).unref();
    });
    const { payload } = session(home, '5a6b7c8d-1111-4222-8333-444455556666');
    const socket = join(home, '.deepbuild', 'hub.sock');
    const took: number[] = [];
    for (let n = 0; n < count; n++) {
      const started = Date.now();
      await send(socket, hookLine(ulid(started), 'PostToolUse', payload('PostToolUse', { tool_name: 'Read', tool_input: { file_path: '/tmp/x' }, tool_use_id: `toolu_${n}`, tool_response: {} })));
      took.push(Date.now() - started);
    }
    return took;
  } finally {
    hub.kill('SIGTERM');
    await new Promise((gone) => { if (hub.exitCode !== null) gone(undefined); else hub.once('exit', gone); });
    removeHome(home);
  }
}

describe("the first hook a hub reads after it reports ready", () => {
  it("is acknowledged within deep-hook's 20 ms, as the hooks after it are, on a hub started as its login service starts it", async () => {
    const [first, ...rest] = await acksAfterReady(200);
    process.stdout.write(`first ack ${first} ms; the next five ${rest.slice(0, 5).join(', ')} ms; the slowest of the other ${rest.length} ${Math.max(...rest)} ms\n`);
    expect(first, `the hooks after it took at most ${Math.max(...rest)} ms`).toBeLessThan(ACK_BUDGET_MS);
  }, 60_000);
});
