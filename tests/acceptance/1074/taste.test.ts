import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Size, type Tab } from '../172/helpers.ts';
import { REPO, declaredOf, inconclusive, int, obj, runFor, sha256, show, stepRateOf, type Example, type JsonValue } from '../945/helpers.ts';
import { isObject } from '../945/judges.ts';
import { asViewer, exportWeb, netCorpus, netExamples } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE } from './judges.ts';

const CRITERION = '#1074.fa46dcf2';
const HERE = join(REPO, 'tests', 'acceptance', String(PART_ISSUE));
const SHOTS = join(REPO, 'target', 'acceptance', String(PART_ISSUE));
const TASTE = join(HERE, 'TASTE.json');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const VIEWPORT: Size = [1280, 720];
const SEEK_DEADLINE_MS = 60_000;

interface Wire { cdp: { send(method: string, params: Record<string, unknown>, session: string, timeoutMs?: number): Promise<Record<string, unknown>> }; session: string }
const wireOf = (tab: Tab): Wire => tab as unknown as Wire;

async function pageShot(chrome: Chrome, example: Example, bundle: string): Promise<Buffer> {
  const step = int(declaredOf(example).golden['step'], `${example.name}'s golden step`);
  const server = new Server();
  const origin = await server.start(bundle);
  try {
    const what = `${example.name} in the web player, opened from its link to its golden step ${step}`;
    const tab = await chrome.open(`${origin}/index.html#t=${step / stepRateOf(example)}`, { viewport: VIEWPORT });
    try {
      await tab.mustBeReady(what);
      const until = Date.now() + SEEK_DEADLINE_MS;
      let probe = await tab.probe(what);
      while (probe.step !== step && Date.now() < until) probe = await tab.probe(what);
      expect(probe.step, `${what}: the page shows step ${step}`).toBe(step);
      const wire = wireOf(tab);
      await wire.cdp.send('Page.bringToFront', {}, wire.session);
      await tab.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
      const shot = await wire.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, wire.session, 180_000);
      return Buffer.from(String(shot['data'] ?? ''), 'base64');
    } finally { await tab.close(); }
  } finally { await server.stop(); }
}

describe(`AC3 ${CRITERION} a screenshot of each ${MODULE} example played from its web player link, and the one taste call on them`, () => {
  it(`AC3 #1074.fa46dcf2 the check run takes a screenshot of each ${MODULE} example from the page in headless Chrome, opened from its web player link at its golden step, and the call recorded on exactly those says they look right; without it the run is INCONCLUSIVE, never PASS`, async () => {
    const others = readdirSync(HERE).filter((file) => file.endsWith('.ts') && file !== 'taste.test.ts');
    const readers = others.filter((file) => { const source = readFileSync(join(HERE, file), 'utf8'); return ['TASTE.json', 'captureScreenshot'].some((word) => source.includes(word)); });
    expect(readers, 'no other file of this suite takes a picture or reads the taste call').toEqual([]);

    const examples = netExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const corpus = netCorpus();
    const chrome = await Chrome.open();
    const taken: { name: string; png: Buffer }[] = [];
    try {
      for (const example of examples) {
        const run = runFor(corpus, example, `the ${MODULE} examples`);
        expect(run.bot.track.length, `${example.name}'s web bundle carries a track its bot recorded`).toBeGreaterThan(0);
        const png = await pageShot(chrome, example, exportWeb(example, asViewer(run.bot.track)));
        expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${example.name}'s screenshot is a PNG`).toBe(true);
        expect([png.readUInt32BE(16), png.readUInt32BE(20)], `${example.name}'s screenshot is the page's viewport`).toEqual(VIEWPORT);
        taken.push({ name: example.name, png });
      }
    } finally { await chrome.close(); }
    const hashes: Record<string, string> = Object.fromEntries(taken.map((t) => [`${t.name}.png`, sha256(t.png)]));
    expect(new Set(Object.values(hashes)).size, `the ${MODULE} examples' screenshots are ${taken.length} different pictures`).toBe(taken.length);
    mkdirSync(SHOTS, { recursive: true });
    for (const t of taken) writeFileSync(join(SHOTS, `${t.name}.png`), t.png);
    const listed = taken.map((t) => `  target/acceptance/${PART_ISSUE}/${t.name}.png  ${hashes[`${t.name}.png`]}`).join('\n');
    console.log(`${CRITERION}: the screenshots taken in this run from the page in headless Chrome:\n${listed}`);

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
    const other = Object.keys(hashes).filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${show(recorded[name])}, taken ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${CRITERION}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  });
});
