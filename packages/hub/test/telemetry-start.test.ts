import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { client, withHub } from './hub.js';

it("the CLI may ask the hub for its OTLP receiver and gets the receiver's state; an app connection is refused for its role", async () => {
  await withHub(async (root) => {
    const socket = join(root, 'hub.sock');
    const cli = await client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
    expect(['running', 'off']).toContain((await cli('telemetry.start', {})).receiver);
    const app = await client(socket, readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim(), 'app');
    await expect(app('telemetry.start', {})).rejects.toThrow('"code":"role"');
  });
}, 60_000);
