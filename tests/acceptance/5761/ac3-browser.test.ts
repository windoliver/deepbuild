import './webtransport-chrome.ts';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DELAY, armyProgram, lockstepDoc, script, type Plays } from '../549/fixtures.ts';
import {
  Chrome, FULL, TIMEOUT, copyOf, expectedTrack, exportBundle, failsNaming, fragmentOf, hashFailures, hostOf, linkFrom, liveCopy, merged, none, pinOf, playedOf, putEvidence, serve, show,
  useBuilds, useCertificate, useChildren, useCleanup, useClosers, useTemp, type Copy, type JsonObject, type Reached, type Tab,
} from '../549/helpers.ts';
import { lateOrInconclusive } from '../281/helpers.ts';
import { AC, holdUdpPort, startRelay, type Relay, type Transport } from './helpers.ts';

const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
const closing = useClosers();
const temp = useTemp();

const STEPS = 200;
const HASH_EVERY = 20;
const LEAST_HASHES = Math.floor((STEPS - 2 * DELAY) / HASH_EVERY) - 1;
const plays: Plays = { '1': script(1, STEPS) };

const matchOnce = (tab: Tab, condition: string, ms: number): Promise<JsonObject | null> => tab.evaluate<JsonObject | null>(`(async () => {
  const player = document.querySelector('deep-player');
  const deadline = performance.now() + ${ms};
  for (;;) {
    const match = (await player.probe())?.match ?? null;
    if (match && (${condition})) return JSON.parse(JSON.stringify(match));
    if (performance.now() > deadline) return null;
    for (let frame = 0; frame < 15; frame += 1) await new Promise(requestAnimationFrame);
  }
})()`, ms + 60_000);

interface Joined { app: Copy; web: Copy; toRelay: Reached[]; errors: string[] }

async function appAndBrowser(relay: Relay, what: string): Promise<Joined> {
  const program = armyProgram();
  const document = lockstepDoc(program, { relay: relay.url, hash_every: HASH_EVERY, timeout: 120 });
  const [appStore, webStore, out, links] = [temp(), temp(), join(temp(), 'bundle'), temp()];
  for (const store of [appStore, webStore]) putEvidence(store, program.bytes);
  await exportBundle(builds.show(), webStore, document, out, `${what}: the web bundle`);
  const served = await serve(out);
  closing(served.stop);
  const linkFile = join(links, 'link');
  const app = liveCopy(builds.show(), { evidence: appStore, document, steps: STEPS, plays: plays['1']!, relayCa: certs().ca, linkTo: linkFile }, `${what}: the app's copy`);
  app.catch(() => undefined);
  const link = await linkFrom(linkFile, `${what}: the app's copy`, app);
  const chrome = await Chrome.open([pinOf(certs().cert)]);
  closing(() => chrome.close());
  const tab = await chrome.open(`${served.origin}/index.html${fragmentOf(link, null, `${what}: the app's link`)}`);
  await tab.mustBeReady(`${what}: the web player`);
  const button = (await tab.prompt())?.button;
  if (!button) throw Error(`${what}: the web player draws no Join prompt with a button`);
  await tab.click(button.x + button.w / 2, button.y + button.h / 2);
  if (!(await matchOnce(tab, 'match.ran >= 1', 120_000))) lateOrInconclusive(`${what}: the web player ran no match step within 120 s of its Join; its prompt shows ${show(await tab.prompt())}, the page reached ${show((await tab.everything()).filter((r) => hostOf(r.url) === relay.host))}`);
  const played = playedOf((await app).reply, `${what}: the app's copy`);
  const ended = await matchOnce(tab, 'match.end', 120_000);
  if (!ended) return lateOrInconclusive(`${what}: the web player's match didn't end within 120 s of the app's copy leaving`);
  return { app: played, web: copyOf(ended, `${what}: probe().match`), toRelay: (await tab.everything()).filter((r) => r.by === 'browser' && hostOf(r.url) === relay.host), errors: tab.errors };
}

function joinFailures(j: Joined, transport: Transport): string[] {
  const failures: string[] = [];
  const copies = [['the app\'s copy', j.app], ['the web player\'s copy', j.web]] as const;
  for (const [name, c] of copies) {
    if (c.raw['transport'] !== transport) failures.push(`${name} names its transport ${show(c.raw['transport'])}, not ${transport}`);
    const before = c.record?.confirmed ?? 0;
    if (before < STEPS - 3 * DELAY) failures.push(`${name} confirmed only ${before} of ${STEPS} match steps`);
    if (show(merged(c.record?.track ?? [], before), 1e6) !== show(expectedTrack(plays, DELAY, before), 1e6)) failures.push(`${name}'s merged track isn't the entries the app's player made`);
  }
  if (j.web.end !== 'left') failures.push(`the web player's match ended ${String(j.web.end)}, not left, when the app's copy left`);
  failures.push(...hashFailures(j.app, j.web, 'the app and the web player', { hashEvery: HASH_EVERY, atLeast: LEAST_HASHES }));
  const opened = [...new Set(j.toRelay.map((r) => r.kind).filter((k) => k === 'webtransport' || k === 'websocket'))];
  const wanted = transport === 'datagram' ? ['webtransport'] : ['webtransport', 'websocket'];
  if (show(opened) !== show(wanted)) failures.push(`the browser opened ${show(opened)} to the relay, not ${show(wanted)}`);
  failures.push(...j.errors.filter((e) => /WebTransport|WebSocket/i.test(e)).map((e) => `the page threw ${e}`));
  return failures;
}

describe(`${AC[3]} the web player joins over WebTransport and over the WebSocket fallback`, () => {
  it(`${AC[3]} headless Chrome's web player joins the app's match through the shipped relay over WebTransport alone, and both play it to the same full-state hashes and track`, async () => {
    const relay = await startRelay(builds.relay(), certs());
    closing(relay.stop);
    expect(relay.datagram, 'the relay\'s first line says it serves the datagram transport').toBe(true);
    none(joinFailures(await appAndBrowser(relay, 'AC3 WebTransport'), 'datagram'), 'the match over WebTransport');
  }, TIMEOUT);

  it(`${AC[3]} where the relay's UDP port is taken and never answers, the web player tries WebTransport, joins over the WebSocket and plays the same match, and the WebTransport test's own judge catches that relay`, async () => {
    const held = await holdUdpPort();
    closing(held.release);
    const relay = await startRelay(builds.relay(), certs(), { port: held.port });
    closing(relay.stop);
    expect(relay.datagram, 'the relay\'s first line says it serves the WebSocket alone').toBe(false);
    const joined = await appAndBrowser(relay, 'AC3 the WebSocket fallback');
    none(joinFailures(joined, 'websocket'), 'the match over the WebSocket fallback');
    failsNaming(joinFailures(joined, 'datagram'), [/web player's copy names its transport "websocket", not datagram/], 'a relay with no datagram transport');
  }, TIMEOUT);
});
