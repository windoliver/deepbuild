import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import { REPO, declaredOf, inconclusive, int, obj, runFor, sha256, show, stepRateOf, type Example, type JsonValue } from '../945/helpers.ts';
import { isObject } from '../945/judges.ts';
import { asViewer, exportWeb, skinCorpus, skinExamples, skinUsers } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE, usersOf } from './judges.ts';

const CRITERION = '#1078.244d0dfd';
const HERE = join(REPO, 'tests', 'acceptance', String(PART_ISSUE));
const SHOTS = join(REPO, 'target', 'acceptance', String(PART_ISSUE));
const TASTE = join(HERE, 'TASTE.json');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBM_SIGNATURE = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const SEEK_DEADLINE_MS = 60_000;
const PLAY_MARGIN_MS = 180_000;

interface Wire { cdp: { send(method: string, params: Record<string, unknown>, session: string, timeoutMs?: number): Promise<Record<string, unknown>> }; session: string }
const wireOf = (tab: Tab): Wire => tab as unknown as Wire;

async function stepReached(tab: Tab, step: number, what: string): Promise<void> {
  const until = Date.now() + SEEK_DEADLINE_MS;
  let probe = await tab.probe(what);
  while (probe.step !== step && Date.now() < until) probe = await tab.probe(what);
  expect(probe.step, `${what}: the page shows step ${step}`).toBe(step);
}

async function canvasShot(tab: Tab, what: string): Promise<Buffer> {
  const box = await tab.evaluate<number[] | null>(`(async () => {
    for (let k = 0; k < 2; k++) await new Promise((drawn) => requestAnimationFrame(drawn));
    const c = document.querySelector('deep-player canvas'); if (!c) return null;
    const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height];
  })()`);
  if (!box || box[2]! <= 0 || box[3]! <= 0) return expect.fail(`${what}: the page shows the player's canvas, got ${show(box)}`);
  const shot = await wireOf(tab).cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: { x: box[0], y: box[1], width: box[2], height: box[3], scale: 1 } }, wireOf(tab).session, 180_000);
  const png = Buffer.from(String(shot['data'] ?? ''), 'base64');
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${what}: the page's screenshot is a PNG`).toBe(true);
  return png;
}

async function filmOfPlay(tab: Tab, ms: number, what: string): Promise<Buffer> {
  const state = await tab.evaluate<string>(`(() => {
    const c = document.querySelector('deep-player canvas'); if (!c) return 'no canvas';
    const recorder = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm' });
    const parts = []; recorder.ondataavailable = (e) => parts.push(e.data);
    Object.defineProperty(window, '__deep1078film', { value: { recorder, parts } });
    recorder.start(1000); return recorder.state;
  })()`);
  expect(state, `${what}: the page records the player's canvas`).toBe('recording');
  await tab.playToEnd(what, ms);
  const b64 = await tab.evaluate<string>(`new Promise((done) => {
    const film = window.__deep1078film;
    film.recorder.onstop = async () => {
      const bytes = new Uint8Array(await new Blob(film.parts, { type: 'video/webm' }).arrayBuffer());
      let text = ''; for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      done(btoa(text));
    };
    film.recorder.stop();
  })`, 180_000);
  const webm = Buffer.from(b64 ?? '', 'base64');
  expect(webm.length > 1024 && webm.subarray(0, 4).equals(WEBM_SIGNATURE), `${what}: the page's recording is a WebM film (${webm.length} bytes)`).toBe(true);
  return webm;
}

async function fromThePage(chrome: Chrome, example: Example, filmed: boolean): Promise<{ png: Buffer; webm: Buffer | null }> {
  const track = asViewer(runFor(skinCorpus(), example, `the ${MODULE} examples`).bot.track);
  expect(track.length, `${example.name}'s screenshot is taken on a track its bot recorded`).toBeGreaterThan(0);
  const step = int(declaredOf(example).golden['step'], `${example.name}'s golden step`);
  const rate = stepRateOf(example);
  const server = new Server();
  const origin = await server.start(exportWeb(example, track));
  try {
    const what = `${example.name} in the web player, opened from its link at its golden step ${step}`;
    const tab = await chrome.open(`${origin}/index.html#t=${step / rate}`);
    try {
      await tab.mustBeReady(what);
      await stepReached(tab, step, what);
      const png = await canvasShot(tab, what);
      const webm = filmed ? await filmOfPlay(tab, (example.steps / rate) * 1000 + PLAY_MARGIN_MS, `${example.name} playing in the web player`) : null;
      return { png, webm };
    } finally { await tab.close(); }
  } finally { await server.stop(); }
}

describe(`AC3 ${CRITERION} a screenshot of each ${MODULE} example and a recording of one playing in the web player, and the one taste call on them`, () => {
  it(`AC3 #1078.244d0dfd the check run takes a screenshot of each ${MODULE} example, at least ${LEAST}, from the piece in the web player, and a recording of the first that plays a clip, and the call recorded on exactly those says they look right; without it the run is INCONCLUSIVE, never PASS`, async () => {
    const others = readdirSync(HERE).filter((file) => file.endsWith('.ts') && file !== 'taste.test.ts');
    const readers = others.filter((file) => { const source = readFileSync(join(HERE, file), 'utf8'); return ['TASTE.json', 'captureScreenshot', 'MediaRecorder'].some((word) => source.includes(word)); });
    expect(readers, 'no other file of this suite takes a picture or a recording or reads the taste call').toEqual([]);

    const examples = skinExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const filmed = usersOf('skin.clip', skinUsers())[0];
    expect(filmed, `a ${MODULE} example plays a clip, to be recorded`).toBeDefined();
    const chrome = await Chrome.open();
    const taken: { name: string; png: Buffer; webm: Buffer | null }[] = [];
    try {
      for (const example of examples) taken.push({ name: example.name, ...(await fromThePage(chrome, example, example.name === filmed)) });
    } finally { await chrome.close(); }
    const hashes: Record<string, string> = Object.fromEntries(taken.map((t) => [`${t.name}.png`, sha256(t.png)]));
    expect(new Set(Object.values(hashes)).size, `the ${MODULE} examples' screenshots are ${taken.length} different pictures`).toBe(taken.length);
    mkdirSync(SHOTS, { recursive: true });
    for (const t of taken) { writeFileSync(join(SHOTS, `${t.name}.png`), t.png); if (t.webm) writeFileSync(join(SHOTS, `${t.name}.webm`), t.webm); }
    const listed = taken.map((t) => [`  target/acceptance/${PART_ISSUE}/${t.name}.png  ${hashes[`${t.name}.png`]}`, ...(t.webm ? [`  target/acceptance/${PART_ISSUE}/${t.name}.webm  ${sha256(t.webm)}`] : [])].join('\n')).join('\n');
    console.log(`${CRITERION}: the screenshots and the recording taken in this run from the web player's page in headless Chrome:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/${PART_ISSUE}/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(PART_ISSUE);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${show(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${show(maker)}`).toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), `TASTE.json names one screenshot per ${MODULE} example`).toEqual(Object.keys(hashes).sort());
    expect(Object.keys(obj(call['recordings'], 'TASTE.json: recordings, by name')).sort(), 'TASTE.json names the one recording').toEqual([`${filmed}.webm`]);
    const other = Object.keys(hashes).filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${show(recorded[name])}, taken ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${CRITERION}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  });
});
