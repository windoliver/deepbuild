import { tempDir } from '../16/helpers.ts';
import { Provider, type Kind } from '../65/fixtures/providers.ts';
import {
  cleanup as cleanup65, inboxRow, install, MINUTE, ofKind, openInNeedsYou, TOKEN, waitFor, within, world as world65, type Line, type World, type WorldOptions,
} from '../65/helpers.ts';
import { channelPackage } from './channels.ts';

const EVERY_KIND = ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'];
const started: Provider[] = [];

const settingsOf = (kind: Kind, p: Provider): Line => ({
  api: p.api,
  ...(kind === 'chat' ? { token: TOKEN } : {}),
  ...(kind === 'email' ? { to: 'you@example.invalid' } : {}),
  ...(kind === 'text' ? { to: '+15555550100' } : {}),
});

export async function world(o: WorldOptions): Promise<World> {
  const providers: Partial<Record<Kind, Provider>> = {};
  const settings: Record<string, Line> = {};
  for (const kind of o.channels) {
    const p = await Provider.start(kind, kind === 'chat' ? TOKEN : undefined);
    started.push(p);
    providers[kind] = p;
    settings[kind] = settingsOf(kind, p);
  }
  const routes = o.routes ?? [{ kinds: EVERY_KIND, to: [...o.channels, ...Object.keys(o.extra ?? {})] }];
  const w = await world65({
    ...o, channels: [], routes, extra: { ...(o.extra ?? {}), ...settings },
    beforeInstall: (x) => { Object.assign(x.providers, providers); o.beforeInstall?.(x); },
  });
  for (const kind of o.channels) await install(w, channelPackage(kind, tempDir()));
  for (const kind of o.channels) {
    await waitFor(() => providers[kind]!.calls.length > 0, MINUTE, `the ${kind} channel's first call to its provider once installed (the hub calls receive() at least once a second)`);
  }
  return w;
}

export async function settledWithin<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let settled: { value: T } | { error: unknown } | undefined;
  promise.then((value) => { settled = { value }; }, (error: unknown) => { settled = { error }; });
  const got = await within(ms, () => settled);
  if (got && 'error' in got) throw got.error;
  return got?.value;
}

export async function answerCounted(w: World, ask: string): Promise<boolean> {
  if ((await ofKind(w, 'ask.answered', ask)).length) return true;
  if ((await ofKind(w, 'decision.created')).some((e) => e.data.ask === ask)) return true;
  return !openInNeedsYou(await inboxRow(w, ask));
}

export async function cleanup(): Promise<void> {
  await cleanup65();
  for (const p of started.splice(0)) await p.stop().catch(() => undefined);
}
