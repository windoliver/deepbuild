import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deep } from '../16/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import { channelPackage, removeChannelPackages } from '../65-redraft-1582b/channels.ts';
import { cleanup as cleanup1606, hubWorld, TOKEN, type ChannelWorld } from '../1606/helpers.ts';

export * from '../1606/helpers.ts';

const providers: Provider[] = [];

export async function channelWorld(o: { mode?: number; plant?: string; send?: boolean } = {}): Promise<ChannelWorld> {
  const provider = await Provider.start('chat', TOKEN);
  providers.push(provider);
  let file = '';
  const w = await hubWorld({
    ...(o.plant ? { plant: o.plant } : {}),
    ...(o.send ? { asks: [{ source: 'deep_ask.choice', question: 'Which name for the export button?' }] } : {}),
    files: (root) => {
      file = join(root, 'channels.json');
      const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: ['chat'] }];
      writeFileSync(file, `${JSON.stringify({ channels: { chat: { api: provider.api, token: TOKEN } }, routes, quiet: null }, null, 2)}\n`);
      chmodSync(file, o.mode ?? 0o600);
    },
  });
  const folder = channelPackage('chat');
  const r = await deep(w.home, ['install', folder], { timeoutMs: 300_000 });
  if (r.code !== 0) throw Error(`BLOCKED: setup: deep install ${folder} exited ${r.code}: ${r.stdout.slice(-1500)} ${r.stderr.slice(-1500)}`);
  return { ...w, provider, file };
}

export async function cleanup(): Promise<void> {
  for (const provider of providers.splice(0)) await provider.stop().catch(() => undefined);
  await cleanup1606();
  removeChannelPackages();
}
