import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control } from '../16/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import { waitFor } from '../65/helpers.ts';
import { channelPackage, removeChannelPackages } from '../65-redraft-1582b/channels.ts';
import { blocked, restart } from '../1101/helpers.ts';
import { cleanup as cleanup3252, deepAsYou, SECOND, type World } from '../3252/helpers.ts';

export * from '../3252/helpers.ts';

const relays: Provider[] = [];

async function pairPhone(w: World): Promise<void> {
  const conn = await control(w.hub);
  try {
    const pair = await conn.call('device.pair', { name: 'Test phone', public_key: randomBytes(32).toString('base64url') }, 60_000);
    if (pair.error) blocked(`device.pair of the phone was refused: ${JSON.stringify(pair.error)}`);
  } finally {
    conn.close();
  }
}

export async function withChannel(w: World): Promise<Provider> {
  const relay = await Provider.start('paseo');
  relays.push(relay);
  const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: ['paseo'] }];
  writeFileSync(join(w.root, 'channels.json'), `${JSON.stringify({ channels: { paseo: { api: relay.api } }, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  await restart(w);
  await pairPhone(w);
  const r = await deepAsYou(w, ['install', channelPackage('paseo')]);
  if (r.code !== 0) blocked(`deep install of the paseo channel exited ${r.code}: ${r.text.slice(-1200)}`);
  await waitFor(() => relay.calls.length > 0, 60 * SECOND, 'the paseo channel\'s first call to its provider once installed')
    .catch(() => blocked('the paseo channel made no call to its provider within 60 s of its install'));
  return relay;
}

export async function cleanup(): Promise<void> {
  for (const relay of relays.splice(0)) await relay.stop().catch(() => undefined);
  await cleanup3252();
  removeChannelPackages();
}
