import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ID, REPO, Script, TIMEOUT, WINDOW, atSeconds, criterion, followingOf, inconclusive, isObject, none, obj, pngSize, presented, recordingOf, requireMac, runScreen, runShow, scenario, sha256, show,
  useShow, useTemp, type Distance, type JsonObject, type JsonValue, type Size,
} from './helpers.ts';
import { UNDER_BRIDGE_AT, circling } from './fixtures.ts';

const CRITERION = "Shown to you: screenshots of the circling entity followed at close, mid and wide and the bridge pass, taken by the check run from the renderer's own output, with a recording of the follow and the drag that ends it, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it";
const AC = criterion(7, CRITERION);

const bin = useShow();
const temp = useTemp();

const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '1257');
const TASTE = join(HERE, 'TASTE.json');
const STILLS = ['follow-close.png', 'follow-mid.png', 'follow-wide.png', 'bridge-pass.png'] as const;
const RECORDING = 'follow-and-drag.apng';
const NAMES = [...STILLS, RECORDING];
const SIZE: Size = WINDOW;
const FOLLOW_AT = atSeconds(0.5);
const SHOT_AT = atSeconds(4);
const DRAG_AT = atSeconds(5);
const BRIDGE_AT = atSeconds(UNDER_BRIDGE_AT);

interface Take { calls: JsonObject[]; evidence: string; doc: string }
function take(n: number, distance: Distance, o: { bridge?: boolean; drag?: boolean; until: number }): Take {
  const f = circling(n, { size: SIZE, ...(o.bridge ? { bridge: true } : {}) });
  const s = new Script();
  const shown = s.present(f.id, f.document);
  s.follow(distance, FOLLOW_AT);
  if (o.drag) s.drag([SIZE[0] / 2, SIZE[1] / 2], [120, -40], DRAG_AT);
  const held = s.scope(o.until);
  const evidence = temp();
  const what = `AC7 the truck followed at ${distance}${o.bridge ? ' under the bridge' : ''}${o.drag ? ' and dragged at 5 s' : ''}`;
  const r = runShow(bin(), scenario(evidence, f.id, SIZE, s.calls), what);
  presented(r[shown], what);
  const want = o.drag ? null : { entity: 'truck', distance };
  const got = followingOf(r[held], what);
  none(JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: state.following is ${show(got)}, want ${show(want)}`], `${what}: what the picture is of, read from the run and never from a picture`);
  return { calls: s.calls, evidence, doc: f.id };
}

describe(`${AC} the pictures of the follow and the one taste call on them`, () => {
  it(`${AC} the check run takes the stills and the recording from the app's window, and the call recorded on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const others = readdirSync(HERE).filter((f) => f.endsWith('.test.ts') && f !== 'ac07-taste.test.ts');
    const readers = others.filter((f) => { const s = readFileSync(join(HERE, f), 'utf8'); return s.includes('TASTE.json') || s.includes('runScreen'); });
    expect(readers, 'no other test file of this suite takes a picture or reads the taste call').toEqual([]);
    requireMac('the screenshots');

    const takes = {
      close: take(11, 'close', { until: SHOT_AT }), mid: take(12, 'mid', { until: SHOT_AT }), wide: take(13, 'wide', { until: SHOT_AT }),
      bridge: take(14, 'mid', { bridge: true, until: BRIDGE_AT }), drag: take(15, 'mid', { drag: true, until: DRAG_AT + atSeconds(1) }),
    };
    const out = temp();
    const shot = (t: Take, when: number, scale: number, name: string): Buffer => {
      const calls = t.calls.filter((c) => (c['call'] === 'deep_show' || c['call'] === 'input') && (c['at'] as number) <= when);
      return runScreen(bin(), scenario(t.evidence, t.doc, SIZE, calls), join(out, name), when, scale, `AC7 the window: ${name}`);
    };
    const stills: Record<typeof STILLS[number], Buffer> = {
      'follow-close.png': shot(takes.close, SHOT_AT, 2, 'follow-close.png'),
      'follow-mid.png': shot(takes.mid, SHOT_AT, 2, 'follow-mid.png'),
      'follow-wide.png': shot(takes.wide, SHOT_AT, 2, 'follow-wide.png'),
      'bridge-pass.png': shot(takes.bridge, BRIDGE_AT, 2, 'bridge-pass.png'),
    };
    for (const name of STILLS) expect(pngSize(stills[name], name), `${name} is the reference window at 2×`).toEqual([WINDOW[0] * 2, WINDOW[1] * 2]);
    expect(new Set(Object.values(stills).map(sha256)).size, 'the four stills are four pictures').toBe(4);
    const frames = [0.5, 1, 2, 3, 4, 4.75, 5, 5.25, 5.5, 6].map((s, k) => shot(takes.drag, atSeconds(s), 1, `frame-${k}.png`));
    const files: Record<string, Buffer> = { ...stills, [RECORDING]: recordingOf(frames, 2) };
    mkdirSync(SHOTS, { recursive: true });
    for (const name of NAMES) writeFileSync(join(SHOTS, name), files[name]!);
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n]!)]));
    const listed = NAMES.map((n) => `  target/acceptance/1257/${n}  ${hashes[n]}`).join('\n');
    console.log(`${ID[7]}: pictures taken in this run from the app's window:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/1257/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (err) { return expect.fail(`TASTE.json is not JSON: ${(err as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(1257);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID[7]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${show(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${show(maker)}`).toBe(true);
    expect(isObject(call['screenshots']), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = call['screenshots'] as JsonObject;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${show(recorded[n])}, taken ${hashes[n]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${ID[7]}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  }, TIMEOUT);
});
