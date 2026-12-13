import { join } from 'node:path';
import { expect } from 'vitest';
import {
  Chrome, LIVE_MS, exportBundle, fragmentOf, gaveUp, linkFrom, liveCopy, pinOf, playedOf, putEvidence, serve, startDoor, startRelay,
  type Builds, type Certs,
} from '../549/helpers.ts';
import { copy551Of, type Copy551 } from '../551/helpers.ts';
import { seeded } from '../546/helpers.ts';
import { DOC_ID, FLICKS, isObject, num, obj, type Example, type JsonObject } from './helpers.ts';

export interface Play { step: number; control: string; value: number }
export type Plays = Record<string, Play[]>;

export function netOf(ex: Example): JsonObject {
  const match = obj(obj(ex.document['items'], 'the arena match\'s items')['match'], 'the arena match\'s net item match');
  expect(match['kind'], 'match is a net item').toBe('net@1');
  return obj(match['params'], 'match\'s params');
}
export const rateOfNet = (net: JsonObject): number => (net['step_rate'] === undefined ? 60 : num(net['step_rate'], 'match.step_rate'));
export const delayOfNet = (net: JsonObject): number => (net['delay'] === undefined ? 2 : num(net['delay'], 'match.delay'));

export function arenaDoc(ex: Example, net: JsonObject): JsonObject {
  const doc = JSON.parse(JSON.stringify(ex.document)) as JsonObject;
  doc['id'] = DOC_ID;
  const match = (doc['items'] as JsonObject)['match'] as JsonObject;
  match['params'] = { ...(match['params'] as JsonObject), ...net };
  return doc;
}

export function arenaPlays(steps: number): Plays {
  const r = seeded(275_05);
  const values = [-1, -0.5, 0, 0.5, 1];
  const at = Array.from({ length: Math.floor((steps - 40) / 6) }, (_, i) => i * 6);
  return Object.fromEntries([1, 2].map((p) => [String(p), at.flatMap((k) => [
    { step: k, control: `move${p}`, value: values[Math.floor(r() * values.length)]! },
    ...(k % 18 === 0 ? [{ step: k, control: `fire${p}`, value: 1 }] : []),
  ])]));
}

export function playsFromRecord(c: Copy551, player: number, before: number, rate: number, delay: number): Play[] {
  const step = FLICKS / rate;
  return (c.record?.track ?? []).filter((e) => e.player === player && e.t < before * step).sort((x, y) => x.t - y.t || x.seq - y.seq)
    .map((e) => ({ step: e.t / step - delay, control: e.control, value: Number(e.value) }));
}

function keysOf(doc: JsonObject): [string, number][] {
  const controls = isObject(doc['controls']) ? doc['controls'] : {};
  return ['move2', 'fire2'].flatMap((name) => {
    const c = controls[name];
    return isObject(c) && isObject(c['keys']) ? Object.entries(c['keys']).filter((e): e is [string, number] => typeof e[1] === 'number') : [];
  });
}
const codeOf = (key: string): string => (/^\d$/.test(key) ? `Digit${key}` : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key);
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export interface LiveAsk { builds: Builds; certs: () => Certs; temp: () => string; closing: (f: () => Promise<void> | void) => void; ex: Example; window: number; steps: number; plays: Play[]; what: string }
export interface LivePlayed { app: Copy551; web: Copy551; presses: number[] }
export async function appAndWebArena(o: LiveAsk): Promise<LivePlayed> {
  const net = netOf(o.ex);
  const relay = await startRelay(o.builds.relay(), o.certs());
  o.closing(() => relay.stop());
  const holdMs = Math.round((Math.max(o.window, 1) * 1000) / rateOfNet(net));
  const door = await startDoor(relay.host, o.certs(), { delayMs: [0, holdMs], seed: 275, signals: false });
  o.closing(() => door.close());
  const document = arenaDoc(o.ex, { window: o.window, relay: door.url, hash_every: 1, timeout: 120 });
  const [appStore, webStore, out, links] = [o.temp(), o.temp(), join(o.temp(), 'bundle'), o.temp()];
  for (const store of [appStore, webStore]) putEvidence(store, o.ex.program.bytes);
  await exportBundle(o.builds.show(), webStore, document, out, `${o.what}: the web bundle`);
  const served = await serve(out);
  o.closing(() => served.stop());
  const linkFile = join(links, 'link');
  const app = liveCopy(o.builds.show(), { evidence: appStore, document, steps: o.steps, plays: o.plays, relayCa: o.certs().ca, linkTo: linkFile }, `${o.what}: the app's copy`);
  let appDone = false;
  app.then(() => { appDone = true; }, () => { appDone = true; });
  const link = await linkFrom(linkFile, `${o.what}: the app's copy`, app);
  const chrome = await Chrome.open([pinOf(o.certs().cert)]);
  o.closing(() => chrome.close());
  const tab = await chrome.open(`${served.origin}/index.html${fragmentOf(link, null, `${o.what}: the app's link`)}`);
  await tab.mustBeReady(`${o.what}: the web player`);
  const prompt = await tab.prompt();
  expect(prompt?.button, `${o.what}: the web player draws its own Join prompt with a button: ${JSON.stringify(prompt)}`).toBeTruthy();
  await tab.click(prompt!.button!.x + prompt!.button!.w / 2, prompt!.button!.y + prompt!.button!.h / 2);
  const started = Date.now() + LIVE_MS;
  while (!appDone && Date.now() < started && !(Number((await tab.match())?.['ran'] ?? 0) >= 1)) await sleep(100);
  if (!appDone && Date.now() >= started) gaveUp(`${o.what}: the web player's copy ran no match step after its Join`);
  const keys = keysOf(document);
  const r = seeded(275_052);
  const presses: number[] = [];
  while (!appDone) {
    if (keys.length) {
      const [key, value] = keys[Math.floor(r() * keys.length)]!;
      const code = codeOf(key);
      const vk = key.toUpperCase().charCodeAt(0);
      await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key, windowsVirtualKeyCode: vk });
      await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
      presses.push(value);
    }
    await sleep(300);
  }
  const played = await app;
  const a = playedOf(played.reply, `${o.what}: the app's copy`);
  const until = Date.now() + LIVE_MS;
  let seen = await tab.match();
  while ((seen?.['end'] === null || seen?.['end'] === undefined) && Date.now() < until) { await sleep(250); seen = await tab.match(); }
  if (seen?.['end'] === null || seen?.['end'] === undefined) gaveUp(`${o.what}: the web player's match didn't end after the app's copy left: ${JSON.stringify(seen)?.slice(0, 600)}`);
  return { app: copy551Of(a.raw, `${o.what}: the app's copy`), web: copy551Of(seen, `${o.what}: the web player's copy (probe().match)`), presses };
}
