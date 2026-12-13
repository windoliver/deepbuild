import { Provider, type Kind } from '../65/fixtures/providers.ts';
import {
  cleanup as cleanup65, inboxRow, install, MINUTE, ofKind, openInNeedsYou, TOKEN, waitFor, within, world as world65, type Line, type World, type WorldOptions,
} from '../65/helpers.ts';
import { channelPackage, removeChannelPackages } from './channels.ts';

export * from '../65/helpers.ts';

const started: Provider[] = [];

const settingsFor = (kind: Kind, provider: Provider): Line => ({
  api: provider.api,
  ...(kind === 'chat' ? { token: TOKEN } : {}),
  ...(kind === 'email' ? { to: 'you@example.invalid' } : {}),
  ...(kind === 'text' ? { to: '+15555550100' } : {}),
});

export async function world(o: WorldOptions): Promise<World> {
  const { channels, beforeInstall, extra, ...rest } = o;
  const providers: Partial<Record<Kind, Provider>> = {};
  for (const kind of channels) {
    const provider = await Provider.start(kind, kind === 'chat' ? TOKEN : undefined);
    started.push(provider);
    providers[kind] = provider;
  }
  const own = Object.fromEntries(channels.map((kind) => [kind, settingsFor(kind, providers[kind]!)]));
  const w = await world65({ ...rest, channels: [], extra: { ...own, ...extra } });
  Object.assign(w.providers, providers);
  beforeInstall?.(w);
  for (const kind of channels) await install(w, channelPackage(kind));
  for (const kind of channels) {
    await waitFor(() => providers[kind]!.calls.length > 0, MINUTE, `the ${kind} channel's first call to its provider once installed (the hub calls receive() at least once a second)`);
  }
  return w;
}

export async function settledWithin<T>(promise: Promise<T>, ms: number): Promise<{ value: T } | undefined> {
  let settled: { value: T } | { error: unknown } | undefined;
  promise.then((value) => { settled = { value }; }, (error: unknown) => { settled = { error }; });
  const got = await within(ms, () => settled);
  if (got && 'error' in got) throw got.error;
  return got;
}

export async function countedWithin(w: World, ask: string, ms: number): Promise<void> {
  await within(ms, async () => (await ofKind(w, 'ask.answered', ask)).length > 0
    || (await ofKind(w, 'decision.created')).some((e) => e.data.ask === ask)
    || !openInNeedsYou(await inboxRow(w, ask)));
}

export async function cleanup(): Promise<void> {
  for (const provider of started.splice(0)) await provider.stop().catch(() => undefined);
  await cleanup65();
  removeChannelPackages();
}
