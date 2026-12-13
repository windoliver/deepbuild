import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control, tempDir, type Line } from '../16/helpers.ts';
import { blocked, restart, type World } from '../1101/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import { within } from '../65/helpers.ts';
import { deepAsYou } from '../3252/helpers.ts';
import { channelPackage } from '../65-redraft-1582a/channels.ts';

const SECOND = 1000;

async function cliCall(w: World, method: string, params: Line): Promise<Line> {
  const conn = await control(w.hub);
  try { return await conn.call(method, params, 60_000); } finally { conn.close(); }
}

export async function withChannel(w: World): Promise<Provider> {
  const relay = await Provider.start('paseo');
  const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: ['paseo'] }];
  writeFileSync(join(w.root, 'channels.json'), `${JSON.stringify({ channels: { paseo: { api: relay.api } }, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  await restart(w);
  const pair = await cliCall(w, 'device.pair', { name: 'Test phone', public_key: randomBytes(32).toString('base64url') });
  if (pair.error) blocked(`device.pair of the phone was refused: ${JSON.stringify(pair.error)}`);
  const r = await deepAsYou(w, ['install', channelPackage('paseo', tempDir())]);
  if (r.code !== 0) blocked(`deep install of the paseo channel exited ${r.code}: ${r.text.slice(-1200)}`);
  if (!await within(60 * SECOND, () => relay.calls.length > 0)) blocked('the paseo channel made no call to its provider within 60 s of its install');
  return relay;
}
