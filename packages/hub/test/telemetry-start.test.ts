import { readFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { withHub } from './hub.js';

type Reply = { result?: { receiver?: string; why?: string }; error?: { code: string } };
function askReceiver(root: string, role: string, token: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(join(root, 'hub.sock'));
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('error', reject);
    socket.setTimeout(20_000, () => socket.destroy(Error('hub did not answer'))); // deadline: only bounds the hub's one answer
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (line.hello) socket.write(`${JSON.stringify({ v: 1, hello: role, token })}\n`);
        else if (line.role) socket.write(`${JSON.stringify({ v: 1, id: 1, method: 'telemetry.start', params: {} })}\n`);
        else { socket.destroy(); resolve(line); }
      }
    });
  });
}

it("the CLI may ask the hub for its OTLP receiver and gets the receiver's state; an app connection is refused for its role", async () => {
  await withHub(async (root) => {
    const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
    const cli = await askReceiver(root, 'cli', token);
    expect(cli.error).toBeUndefined();
    expect(['running', 'off']).toContain(cli.result?.receiver);
    const appToken = readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim();
    expect(await askReceiver(root, 'app', appToken)).toMatchObject({ error: { code: 'role' } });
  });
}, 60_000);
