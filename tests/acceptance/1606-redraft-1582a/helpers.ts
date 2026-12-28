import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deep, tempDir } from '../16/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import { cleanup as cleanup1606, hubWorld, TOKEN, type ChannelWorld } from '../1606/helpers.ts';
import { channelPackage } from '../65-redraft-1582a/channels.ts';

const providers: Provider[] = [];

export async function cleanup(): Promise<void> {
  for (const p of providers.splice(0)) await p.stop().catch(() => undefined);
  await cleanup1606();
}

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
  const r = await deep(w.home, ['install', channelPackage('chat', tempDir())], { timeoutMs: 300_000 });
  if (r.code !== 0) throw Error(`BLOCKED: setup: deep install of the chat channel exited ${r.code}: ${r.stdout.slice(-1500)} ${r.stderr.slice(-1500)}`);
  return { ...w, provider, file };
}
