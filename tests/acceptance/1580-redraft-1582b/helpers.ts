import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { deep, startHub, type Line } from '../16/helpers.ts';
import { Confirmer } from '../34/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import { ok, waitFor, within } from '../65/helpers.ts';
import { hubOf } from '../65/redraft-1579/helpers.ts';
import { newOnce } from '../65/redraft-1579/fixtures/phone.ts';
import { channelPackage, removeChannelPackages } from '../65-redraft-1582b/channels.ts';
import { answeredOf, cleanup as cleanup1580, inboxRow, MINUTE, openInNeedsYou, type Device, type Seeded, type SeedAsk, type World } from '../1580/helpers.ts';

export * from '../1580/helpers.ts';

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1580-'));
  made.push(dir);
  return dir;
}
const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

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

export type ChannelName = 'paseo' | 'chat';
export interface WorldOptions { channels: ChannelName[]; seed: SeedAsk[] }
const relays: Provider[] = [];
const TOKEN = `bot-${newOnce()}`;

export async function world(o: WorldOptions): Promise<World> {
  const home = join(tempDir(), 'h');
  mkdirSync(home);
  const root = join(home, '.deepbuild');
  const asks = await seed(root, o.seed);
  const channelRelays: World['relays'] = {};
  const settings: Record<string, Line> = {};
  for (const name of o.channels) {
    const relay = await Provider.start(name, name === 'chat' ? TOKEN : undefined);
    relays.push(relay);
    channelRelays[name] = relay;
    settings[name] = { api: relay.api, ...(name === 'chat' ? { token: TOKEN } : {}) };
  }
  const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: [...o.channels] }];
  writeFileSync(join(root, 'channels.json'), `${JSON.stringify({ channels: settings, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  const confirmer = new Confirmer();
  confirmer.say(true);
  const env = { DEEP_HUB_TEST_CONFIRM: confirmer.path, TZ: 'UTC' };
  const hub = await startHub({ home, env }, 120_000);
  const w: World = { home, root, hub, env, hubId: '', asks, relays: channelRelays, phone: newDevice('Test phone'), app: newDevice("this Mac's DeepBuild app"), confirmer };
  w.hubId = await hubOf(w);
  for (const device of [w.phone, w.app]) device.id = String((await ok(w, 'device.pair', { name: device.name, public_key: device.publicKey })).device);
  for (const name of o.channels) {
    const folder = channelPackage(name);
    const r = await deep(w.home, ['install', folder], { timeoutMs: 300_000 });
    if (r.code !== 0) throw Error(`BLOCKED: setup: deep install ${folder} exited ${r.code}: ${r.stdout.slice(-1500)} ${r.stderr.slice(-1500)}`);
  }
  for (const name of o.channels) await waitFor(() => channelRelays[name]!.calls.length > 0, MINUTE, `the ${name} channel's first call to its provider once installed`);
  return w;
}

export async function countedWithin(w: World, ask: string, ms: number): Promise<void> {
  await within(ms, async () => (await answeredOf(w, ask)).length > 0 || !openInNeedsYou(await inboxRow(w, ask)));
}

export async function cleanup(): Promise<void> {
  for (const relay of relays.splice(0)) await relay.stop().catch(() => undefined);
  await cleanup1580();
  for (const dir of made.splice(0)) if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  removeChannelPackages();
}
