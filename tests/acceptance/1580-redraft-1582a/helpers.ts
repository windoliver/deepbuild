import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { deep, makeHome, startHub, tempDir, type Line } from '../16/helpers.ts';
import { Confirmer } from '../34/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import { hubOf } from '../65/redraft-1579/helpers.ts';
import { newOnce } from '../65/redraft-1579/fixtures/phone.ts';
import { cleanup as cleanup1580, MINUTE, ok, waitFor, type Device, type SeedAsk, type Seeded, type World } from '../1580/helpers.ts';
import { channelPackage } from '../65-redraft-1582a/channels.ts';

export type ChannelName = 'paseo' | 'chat';
const worlds: World[] = [];
const TOKEN = `bot-${newOnce()}`;
const sha256 = (bytes: string): string => createHash('sha256').update(bytes).digest('hex');

function newDevice(name: string): Device {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { name, key: privateKey, publicKey: String(publicKey.export({ format: 'jwk' }).x), id: '' };
}

async function seed(root: string, asks: readonly SeedAsk[]): Promise<Seeded[]> {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const now = () => Date.now();
  const record = await openRecord({ path: join(root, 'ledger.db'), now });
  const core = await openAsks({ record, now, deliver: () => undefined });
  const out: Seeded[] = [];
  for (const a of asks) {
    const row = askSources().find((r) => r.source === a.source);
    if (!row) throw Error(`BLOCKED: setup: ask.sources@1 has no row ${a.source}`);
    const fixture = row.fixture.ask as Line;
    const ask: Line = {
      ...fixture, question: a.question, key: sha256(`#1580 ${a.question}`), deadline: now() + 86_400_000,
      pinned_to: { ...(fixture.pinned_to as Line), ref: (fixture.pinned_to as Line).kind === 'commit' ? sha256(a.question).slice(0, 40) : sha256(a.question) },
    };
    const handle = await core.raise({ writer: 'core', actor: 'you', scope: 'you' }, a.source, ask, a.plan);
    const card = await core.card(handle);
    out.push({ handle, question: a.question, options: card.options.map((o) => ({ id: o.id, label: o.label, decision: String(o.decision) })), plan: card.plan });
  }
  await record.close();
  return out;
}

export async function world(o: { channels: ChannelName[]; seed: SeedAsk[] }): Promise<World> {
  const home = makeHome();
  const root = join(home, '.deepbuild');
  const asks = await seed(root, o.seed);
  const relays: World['relays'] = {};
  const settings: Record<string, Line> = {};
  for (const name of o.channels) {
    const relay = await Provider.start(name, name === 'chat' ? TOKEN : undefined);
    relays[name] = relay;
    settings[name] = { api: relay.api, ...(name === 'chat' ? { token: TOKEN } : {}) };
  }
  const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: [...o.channels] }];
  writeFileSync(join(root, 'channels.json'), `${JSON.stringify({ channels: settings, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  const confirmer = new Confirmer();
  confirmer.say(true);
  const env = { DEEP_HUB_TEST_CONFIRM: confirmer.path, TZ: 'UTC' };
  const hub = await startHub({ home, env }, 120_000);
  const w: World = { home, root, hub, env, hubId: '', asks, relays, phone: newDevice('Test phone'), app: newDevice("this Mac's DeepBuild app"), confirmer };
  worlds.push(w);
  w.hubId = await hubOf(w);
  for (const device of [w.phone, w.app]) device.id = String((await ok(w, 'device.pair', { name: device.name, public_key: device.publicKey })).device);
  for (const name of o.channels) {
    const folder = channelPackage(name, tempDir());
    const r = await deep(w.home, ['install', folder], { timeoutMs: 300_000 });
    if (r.code !== 0) throw Error(`BLOCKED: setup: deep install ${folder} exited ${r.code}: ${r.stdout.slice(-1500)} ${r.stderr.slice(-1500)}`);
  }
  for (const name of o.channels) await waitFor(() => relays[name]!.calls.length > 0, MINUTE, `the ${name} channel's first call to its provider once installed`);
  return w;
}

export async function cleanup(): Promise<void> {
  for (const w of worlds.splice(0)) for (const relay of Object.values(w.relays)) await relay.stop().catch(() => undefined);
  await cleanup1580();
}
