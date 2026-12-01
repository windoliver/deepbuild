import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DOC, ID, LOCK_SURFACE, REPO, Script, WINDOW, atSeconds, atStep, cameraOf, criterion, inconclusive, isObject, lockOf, lookFailures, looksOn, near, none, obj, pngSize, prebuild,
  presented, pt, recordingOf, runScreen, runShow, scenario, sha256, show, trackOf, useTemp, type JsonObject, type JsonValue, type Rect,
} from './helpers.ts';
import { MAP_START, MAP_VIEW_WIDTH, lookDoc, mapDoc, miniCellOnPage } from './fixtures.ts';

const CRITERION = "Shown to you: screenshots of the minimap click easing the camera to its target and the edge pan on a 2D map, taken by the check run from the app at the reference window, with a recording of camera goto, edge pan and mouse look, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it";
const AC = criterion(9, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '543');
const TASTE = join(HERE, 'TASTE.json');
const STILLS = ['goto-before.png', 'goto-easing.png', 'goto-arrived.png', 'edge-pan-before.png', 'edge-pan-after.png'] as const;
const RECORDING = 'goto-edge-pan-look.apng';
const NAMES = [...STILLS, RECORDING];
const PANEL: Rect = [0, 0, WINDOW[0], WINDOW[0] / 2];
const PX_PER_U = PANEL[2] / MAP_VIEW_WIDTH;
const toPanel = ([x, y]: [number, number]): [number, number] => [PANEL[2] / 2 + (x - MAP_START[0]) * PX_PER_U, PANEL[3] / 2 + (y - MAP_START[1]) * PX_PER_U];
const CLICK_AT = atSeconds(2);
const REST_AT = atSeconds(2);
const WANT: [number, number] = [21, 41];
const D = DOC(1);
const OPTIONS = { panels: { p1: PANEL } };

interface Take { calls: JsonObject[]; evidence: string }
function prefix(take: Take, t: number): JsonObject {
  return scenario(take.evidence, [{ doc: D }], take.calls.filter((c) => (c['at'] as number) <= t), OPTIONS);
}

describe(`${AC} the pictures of the goto, the edge pan and the look, and the one taste call on them`, () => {
  it(`${AC} the check run takes the screenshots and the recording from the app at the reference window, and the call recorded on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const others = readdirSync(HERE).filter((f) => f.endsWith('.test.ts') && f !== 'ac09-taste.test.ts');
    const readers = others.filter((f) => { const s = readFileSync(join(HERE, f), 'utf8'); return s.includes('TASTE.json') || s.includes('runScreen'); });
    expect(readers, 'no other test file of this suite takes a picture or reads the taste call').toEqual([]);

    const goto: Take = { calls: [], evidence: temp() };
    const g = new Script();
    const shownMap = g.present(D, mapDoc(goto.evidence));
    g.click(toPanel(miniCellOnPage([10, 20])), CLICK_AT);
    const easing = g.scope(CLICK_AT + atSeconds(0.2));
    const arrived = g.scope(CLICK_AT + atSeconds(0.5));
    goto.calls = g.calls;
    const rg = runShow(scenario(goto.evidence, [{ doc: D }], g.calls, OPTIONS), 'the map in the reference window with a click on minimap cell (10, 20)');
    presented(rg[shownMap]!, 'the 2D map in the reference window');
    const mid = cameraOf(rg[easing]!, 'the scope 0.2 s after the click').target;
    const failures: string[] = [];
    if (near(mid, MAP_START) || near(mid, WANT)) failures.push(`0.2 s after the click the camera's target is ${pt(mid.slice(0, 2))}, want it on its way from ${pt(MAP_START)} to ${pt(WANT)}`);
    if (!near(cameraOf(rg[arrived]!, 'the scope 0.5 s after the click').target, WANT)) failures.push(`0.5 s after the click the camera's target is ${pt(cameraOf(rg[arrived]!, 'the scope').target.slice(0, 2))}, want ${pt(WANT)}`);

    const edge: Take = { calls: [], evidence: temp() };
    const e = new Script();
    e.present(D, mapDoc(edge.evidence));
    e.input({ type: 'move', pos: [PANEL[2] - 4, PANEL[3] / 2] }, REST_AT);
    const panned = e.scope(REST_AT + atSeconds(2));
    edge.calls = e.calls;
    const re = runShow(scenario(edge.evidence, [{ doc: D }], e.calls, OPTIONS), 'the map in the reference window with the pointer resting at the right edge');
    const wantPan: [number, number] = [MAP_START[0] + MAP_VIEW_WIDTH, MAP_START[1]];
    if (!near(cameraOf(re[panned]!, 'the scope after 2 s at the edge').target, wantPan)) failures.push(`after 2 s at the right edge the camera's target is ${pt(cameraOf(re[panned]!, 'the scope').target.slice(0, 2))}, want ${pt(wantPan)}`);
    none(failures, 'what the pictures of the goto and the edge pan are of, read from the run and never from a picture');

    const look: Take = { calls: [], evidence: temp() };
    const l = new Script();
    l.present(D, lookDoc(look.evidence));
    l.click([PANEL[2] / 2, PANEL[3] / 2], atStep(120));
    const locked = l.lock();
    l.motion([0, 0], atStep(125));
    l.motion([40, -12], atStep(150.5));
    l.key('Escape', 'Escape', atStep(180));
    const track = l.track(D, atStep(190));
    look.calls = l.calls;
    const rl = runShow(scenario(look.evidence, [{ doc: D }], l.calls, OPTIONS), 'the look piece in the reference window, locked, moved and released', LOCK_SURFACE);
    if (lockOf(rl[locked]!, 'after the press').held?.control !== 'moves') failures.push('the press in the look piece\'s view doesn\'t lock the pointer');
    failures.push(...lookFailures(looksOn(trackOf(rl[track]!, 'the track').entries, 'moves'), [{ dx: 640, dy: -192, step: 150 }], 'the motion (40, −12) px on step 150'));
    none(failures, 'what the recording\'s look frames are of, read from the run and never from a picture');

    const out = temp();
    const shot = (take: Take, t: number, scale: number, name: string): Buffer => {
      const withoutReads = { ...take, calls: take.calls.filter((c) => c['call'] === 'deep_show' || c['call'] === 'input') };
      return runScreen(prefix(withoutReads, t), join(out, name), t, scale, `the window: ${name}`);
    };
    const stills: Record<typeof STILLS[number], Buffer> = {
      'goto-before.png': shot(goto, CLICK_AT - atSeconds(0.1), 2, 'goto-before.png'),
      'goto-easing.png': shot(goto, CLICK_AT + atSeconds(0.2), 2, 'goto-easing.png'),
      'goto-arrived.png': shot(goto, CLICK_AT + atSeconds(0.5), 2, 'goto-arrived.png'),
      'edge-pan-before.png': shot(edge, REST_AT - atSeconds(0.1), 2, 'edge-pan-before.png'),
      'edge-pan-after.png': shot(edge, REST_AT + atSeconds(2), 2, 'edge-pan-after.png'),
    };
    for (const name of STILLS) expect(pngSize(stills[name], name), `${name} is the reference window at 2×`).toEqual([WINDOW[0] * 2, WINDOW[1] * 2]);
    expect(new Set([stills['goto-before.png'], stills['goto-easing.png'], stills['goto-arrived.png']].map(sha256)).size, 'the window before the click, 0.2 s into the ease and at the target are three pictures').toBe(3);
    expect(stills['edge-pan-after.png'].equals(stills['edge-pan-before.png']), 'the window after the edge pan is another picture than before').toBe(false);
    const frames = [
      ...[0, 0.1, 0.2, 0.3, 0.4].map((dt, k) => shot(goto, CLICK_AT + atSeconds(dt) + 2, 1, `frame-goto-${k}.png`)),
      ...[0, 0.5, 1, 1.5, 2].map((dt, k) => shot(edge, REST_AT + atSeconds(dt), 1, `frame-edge-${k}.png`)),
      ...[110, 130, 160, 185].map((step, k) => shot(look, atStep(step), 1, `frame-look-${k}.png`)),
    ];
    const files: Record<string, Buffer> = { ...stills, [RECORDING]: recordingOf(frames, 2) };
    mkdirSync(SHOTS, { recursive: true });
    for (const name of NAMES) writeFileSync(join(SHOTS, name), files[name]!);
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n]!)]));
    const listed = NAMES.map((n) => `  target/acceptance/543/${n}  ${hashes[n]}`).join('\n');
    console.log(`${ID[9]}: pictures taken in this run from the app's window:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/543/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (err) { return expect.fail(`TASTE.json is not JSON: ${(err as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(543);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID[9]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${show(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${show(maker)}`).toBe(true);
    expect(isObject(call['screenshots']), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = call['screenshots'] as JsonObject;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the five stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${show(recorded[n])}, taken ${hashes[n]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${ID[9]}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  }, 1_800_000);
});
