import { join } from 'node:path';
import { expect } from 'vitest';
import {
  Chrome, LIVE_MS, Script, arr, exportBundle, fragmentOf, gaveUp, linkFrom, liveCopy, num, obj, pinOf, playedOf, presented, putEvidence, runShow, scenario, serve, show,
  startDoor, startRelay, type Builds, type Certs, type JsonObject, type JsonValue, type Tab,
} from '../549/helpers.ts';
import { copy551Of, type Copy551 } from '../551/helpers.ts';
import { FLICKS, exampleOf } from '../275/helpers.ts';
import { arenaDoc, arenaPlays, netOf, rateOfNet } from '../275/match.ts';

export const AC = { 1: '#5633.8fe748b4', 2: '#5633.27795dda' } as const;
export const PLANTED = 'web_live_draws_track';
export const STEPS = 600;
export const MOVERS = { mover1: 'items/mover1/at/pos/0', mover2: 'items/mover2/at/pos/0' } as const;
export type Mover = keyof typeof MOVERS;
const MOVER_NAMES = Object.keys(MOVERS) as Mover[];
const LOCKSTEP = { window: 0, delay: 2 } as const;
const SEAT2_KEYS = ['l', 'l', 'k', 'j', 'j', 'k'] as const;
const SAMPLE_MS = 150;
const FEWEST_FRAMES = 20;
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export interface Frame { n: number; step: number | null; ran: number | null; end: string | null; at: Record<Mover, number | null> }
export interface Live { app: Copy551; frames: Frame[]; document: JsonObject; evidence: string; rate: number }
export interface LiveAsk { builds: Builds; certs: () => Certs; temp: () => string; closing: (f: () => Promise<void> | void) => void; planted?: typeof PLANTED; what: string }
export type Drawn = Map<number, Record<Mover, number>>;

const FRAME_PROBE = `(async () => {
  const p = await document.querySelector('deep-player').probe();
  const values = (p && p.values) || {};
  const m = (p && p.match) || null;
  const at = Object.fromEntries(Object.entries(${JSON.stringify(MOVERS)}).map(([item, path]) => [item, values[path] === undefined ? null : values[path]]));
  return JSON.parse(JSON.stringify({ step: p ? p.step : null, at, ran: m ? m.ran : null, end: m && m.end !== undefined ? m.end : null }));
})()`;

const numberOrNull = (v: JsonValue | undefined): number | null => (typeof v === 'number' ? v : null);
async function frameOf(tab: Tab, n: number): Promise<Frame> {
  const r = obj(await tab.evaluate<JsonValue>(FRAME_PROBE), `frame ${n}: probe()`);
  const at = obj(r['at'], `frame ${n}: probe().values`);
  return {
    n, step: numberOrNull(r['step']), ran: numberOrNull(r['ran']), end: typeof r['end'] === 'string' ? r['end'] : null,
    at: Object.fromEntries(MOVER_NAMES.map((m) => [m, numberOrNull(at[m])])) as Record<Mover, number | null>,
  };
}

async function pressKey(tab: Tab, key: string): Promise<void> {
  const code = `Key${key.toUpperCase()}`;
  const vk = key.toUpperCase().charCodeAt(0);
  await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key, windowsVirtualKeyCode: vk });
  await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
}

async function exportWeb(bin: string, evidence: string, document: JsonObject, out: string, planted: string | undefined, what: string): Promise<void> {
  if (!planted) { await exportBundle(bin, evidence, document, out, what); return; }
  const doc = String(document['id']);
  const s = new Script();
  s.present(doc, document);
  const exported = s.add({ call: 'export', doc, out, video: { codec: 'web' } });
  const r = await runShow(bin, { ...scenario({ evidence, docs: [{ id: doc }], calls: s.calls }), planted }, what);
  presented(r[0], `${what}: the piece`);
  expect(r[exported]!['outcome'], `${what}: the web export delivers the planted bundle: ${show(r[exported], 2000)}`).toBe('exported');
}

export async function liveFrames(o: LiveAsk): Promise<Live> {
  const ex = exampleOf('arena');
  const rate = rateOfNet(netOf(ex));
  const relay = await startRelay(o.builds.relay(), o.certs());
  o.closing(() => relay.stop());
  const door = await startDoor(relay.host, o.certs(), { signals: false });
  o.closing(() => door.close());
  const document = arenaDoc(ex, { ...LOCKSTEP, relay: door.url, timeout: 120 });
  const [appStore, webStore, out, links] = [o.temp(), o.temp(), join(o.temp(), 'bundle'), o.temp()];
  for (const store of [appStore, webStore]) putEvidence(store, ex.program.bytes);
  await exportWeb(o.builds.show(), webStore, document, out, o.planted, `${o.what}: the web bundle`);
  const served = await serve(out);
  o.closing(() => served.stop());
  const linkFile = join(links, 'link');
  const app = liveCopy(o.builds.show(), { evidence: appStore, document, steps: STEPS, plays: arenaPlays(STEPS)['1']!, relayCa: o.certs().ca, linkTo: linkFile }, `${o.what}: the app's copy`);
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
  const frames: Frame[] = [];
  const until = Date.now() + LIVE_MS;
  for (let n = 0; !appDone; n++) {
    if (Date.now() > until) gaveUp(`${o.what}: the app's copy didn't finish its ${STEPS} match steps within ${LIVE_MS / 60_000} minutes of the web player's Join`);
    frames.push(await frameOf(tab, n));
    if (n % 2 === 1) await pressKey(tab, SEAT2_KEYS[(n >> 1) % SEAT2_KEYS.length]!);
    await sleep(SAMPLE_MS);
  }
  const played = playedOf((await app).reply, `${o.what}: the app's copy`);
  return { app: copy551Of(played.raw, `${o.what}: the app's copy`), frames, document, evidence: appStore, rate };
}

export function inMatch(live: Live): Frame[] {
  const confirmed = live.app.record?.confirmed ?? -1;
  return live.frames.filter((f) => f.ran !== null && f.ran >= 1 && f.end === null && f.ran - 1 <= confirmed);
}

export async function appDrawn(bin: string, live: Live, frames: readonly Frame[], what: string): Promise<Drawn> {
  const steps = [...new Set(frames.map((f) => f.ran! - 1))].sort((a, b) => a - b);
  const doc = String(live.document['id']);
  const track = arr(obj(live.app.record?.raw, `${what}: the app copy's record`)['track'], `${what}: the app copy's record.track`);
  const s = new Script();
  s.present(doc, live.document);
  const calls = steps.map((k) => s.add({ call: 'eval', doc, t: (k * FLICKS) / live.rate, track, paths: Object.values(MOVERS) }));
  const r = await runShow(bin, scenario({ evidence: live.evidence, docs: [{ id: doc }], calls: s.calls }), `${what}: the app copy's document played on its record's track`);
  presented(r[0], `${what}: the app copy's document`);
  return new Map(steps.map((k, i) => {
    const reply = r[calls[i]!]!;
    expect(reply['outcome'], `${what}: the app copy's frame at step ${k} evaluates: ${show(reply, 800)}`).toBe('evaluated');
    const values = obj(reply['values'], `${what}: the app copy's frame at step ${k}: values`);
    return [k, Object.fromEntries(MOVER_NAMES.map((m) => [m, num(values[MOVERS[m]], `${what}: the app copy's ${MOVERS[m]} at step ${k}`)])) as Record<Mover, number>];
  }));
}

export const placesDrawn = (frames: readonly Frame[], drawn: Drawn, mover: Mover): number => new Set(frames.map((f) => drawn.get(f.ran! - 1)![mover])).size;

export function frameFailures(frames: readonly Frame[], drawn: Drawn): string[] {
  const f: string[] = [];
  if (frames.length < FEWEST_FRAMES) f.push(`only ${frames.length} of the web player's frames fall in the match at steps the app copy confirmed, fewer than ${FEWEST_FRAMES}`);
  for (const fr of frames) {
    const latest = fr.ran! - 1;
    const want = drawn.get(latest)!;
    const off = MOVER_NAMES.filter((m) => fr.at[m] !== want[m]);
    if (fr.step === latest && off.length === 0) continue;
    f.push(`frame ${fr.n} draws step ${fr.step} while its copy's latest step is ${latest}: ${(off.length ? off : MOVER_NAMES).map((m) => `${m} at ${fr.at[m]}, where the app copy draws it at ${want[m]} at step ${latest}`).join('; ')}`);
  }
  return f;
}
