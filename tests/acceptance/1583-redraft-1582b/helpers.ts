import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { CLI, deep, makeHome, startHub, type Line } from '../16/helpers.ts';
import { Confirmer } from '../34/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import { ok, waitFor } from '../65/helpers.ts';
import { hubOf } from '../65/redraft-1579/helpers.ts';
import { channelPackage, removeChannelPackages } from '../65-redraft-1582b/channels.ts';
import { cleanup as cleanup1583, MINUTE, type Seeded, type World } from '../1583/helpers.ts';
import type { Raised } from '../1583/texts.ts';

export * from '../1583/helpers.ts';

const CHANNEL = 'paseo';
const relays: Provider[] = [];
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

async function seed(root: string, raised: readonly Raised[]): Promise<Record<string, Seeded>> {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(root, 'ledger.db'), now });
  try {
    const core = await openAsks({ record, now, deliver: () => undefined });
    const row = askSources().find((r) => r.source === 'deep_ask.choice');
    if (!row) throw Error('BLOCKED: setup: ask.sources@1 has no row deep_ask.choice');
    const fixture = row.fixture.ask as Line;
    const out: Record<string, Seeded> = {};
    for (const a of raised) {
      const options = a.options.map((o) => ({ ...o, decision: 'none' }));
      const ask: Line = {
        ...fixture, question: a.question, options, recommended: options[0]!.id, default: options[0]!.id,
        key: sha256(`#1583 ${a.name}`), deadline: now() + 86_400_000, pinned_to: { ...(fixture.pinned_to as Line), ref: sha256(a.name) },
      };
      out[a.name] = { ...a, handle: await core.raise({ writer: 'core', actor: 'you', scope: 'you' }, 'deep_ask.choice', ask) };
    }
    return out;
  } finally {
    await record.close();
  }
}

export async function world(raised: readonly Raised[]): Promise<World> {
  if (!existsSync(CLI)) throw Error('BLOCKED: setup: packages/cli/dist/main.js is not built (npm run build --workspaces)');
  const home = makeHome();
  const root = join(home, '.deepbuild');
  const asks = await seed(root, raised);
  const relay = await Provider.start(CHANNEL);
  relays.push(relay);
  const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: [CHANNEL] }];
  writeFileSync(join(root, 'channels.json'), `${JSON.stringify({ channels: { [CHANNEL]: { api: relay.api } }, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  const confirmer = new Confirmer();
  confirmer.say(true);
  const hub = await startHub({ home, env: { DEEP_HUB_TEST_CONFIRM: confirmer.path, TZ: 'UTC' } }, 120_000);
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const w: World = { home, root, hub, hubId: '', relay, phone: { name: 'Test phone', key: privateKey, publicKey: String(publicKey.export({ format: 'jwk' }).x), id: '' }, asks };
  w.hubId = await hubOf(w);
  w.phone.id = String((await ok(w, 'device.pair', { name: w.phone.name, public_key: w.phone.publicKey })).device);
  const folder = channelPackage(CHANNEL);
  const installed = await deep(home, ['install', folder], { timeoutMs: 300_000 });
  if (installed.code !== 0) throw Error(`BLOCKED: setup: deep install ${folder} exited ${installed.code}: ${installed.stdout.slice(-1500)} ${installed.stderr.slice(-1500)}`);
  await waitFor(() => relay.calls.length > 0, MINUTE, `the ${CHANNEL} channel's first call to its provider once installed`)
    .catch((e: Error) => { throw Error(`BLOCKED: setup: ${e.message}; the hub said: ${hub.proc.stderr().slice(-1500)}`); });
  return w;
}

export async function cleanup(): Promise<void> {
  for (const relay of relays.splice(0)) await relay.stop().catch(() => undefined);
  await cleanup1583();
  removeChannelPackages();
}
