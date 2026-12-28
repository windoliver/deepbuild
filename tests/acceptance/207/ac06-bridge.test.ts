import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, P1, P2, REPO, STEP, Script, TIMEOUT, arr, atSeconds, checkpointsOf, criterion, first, hex, isObject, logicOf, named, names, none, obj, on, prebuild, presented, runShow,
  scenario, show, trackOf, useTemp, type JsonObject,
} from './helpers.ts';
import { GOAL, MARBLE_WRITES, PLUGIN, TILT, deviceControl, fallbackSlider, manifestFor, marbleProgram, piece, tiltBytes, tiltDeclaration } from './fixtures.ts';

const CRITERION = "A test bridge registered for ext.test.tilt@1 drives a marble fixture to its goal, and its track replays with the plug-in off to the same full-state hash, every one of its entries showing the writer plugin and the plug-in's ID; a planted bridge that puts writer you in its payload is still recorded as plugin; one that sends a 300 B entry is refused, naming the class; and one that sends while another piece has focus has its entries dropped and counted in device.dropped";
const AC = criterion(6, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(6);
const OTHER = DOC(61);
const PANELS = { panels: { p1: P1, p2: P2 } };
const SENDS = 80;
const STEPS = 300;
const marbleDoc = (evidence: string): JsonObject => piece(evidence, {
  title: 'marble', controls: { tilt: deviceControl(TILT, { from: PLUGIN, fallback: 'lean' }), lean: fallbackSlider('Lean') },
  rules: { id: 'marble', program: marbleProgram(), reads: ['tilt'], writes: MARBLE_WRITES },
});
const otherDoc = (evidence: string): JsonObject => piece(evidence, { title: 'another piece', controls: { level: fallbackSlider() } });
const sendAt = (k: number): number => atSeconds(1) + Math.round((k + 0.5) * STEP);
const installed = (reply: JsonObject, what: string): void => expect(reply['installed'], `${what}: the extension ${PLUGIN} installs with its bridge's class ${TILT}: ${show(reply, 800)}`).toBe(true);
function classesListed(reply: JsonObject): JsonObject[] {
  const row = arr(reply['registries'], 'registries').filter(isObject).find((o) => o['name'] === 'device.class@1');
  return (row && Array.isArray(row['entries']) ? row['entries'] : []).filter(isObject);
}

function played(evidence: string, sends: (s: Script) => number[]): { r: JsonObject[]; shown: number; install: number; track: number; logic: number; registries: number; sent: number[] } {
  const s = new Script();
  const install = s.install(PLUGIN, manifestFor({ [TILT]: tiltDeclaration() }), 2);
  const shown = s.present(D, marbleDoc(evidence));
  s.present(OTHER, otherDoc(evidence));
  s.click([20, 20], atSeconds(0.5));
  const sent = sends(s);
  const track = s.track(D);
  const logic = s.logic(D, STEPS);
  const registries = s.call({ call: 'registries' });
  const r = runShow(scenario(evidence, { [D]: 'p1', [OTHER]: 'p2' }, s.calls, PANELS), 'the marble fixture and its bridge');
  return { r, shown, install, track, logic, registries, sent };
}

describe(`${AC} a device bridge for ext.test.tilt@1`, () => {
  it(`${AC} a test bridge registered for ext.test.tilt@1 drives a marble fixture to its goal, and its track replays with the plug-in off to the same full-state hash, every one of its entries showing the writer plugin and the plug-in's ID`, () => {
    const api = JSON.parse(readFileSync(join(REPO, 'packages', 'contracts', 'extension-api.json'), 'utf8')) as JsonObject[];
    const slots = JSON.parse(readFileSync(join(REPO, 'packages', 'contracts', 'hub-slots.json'), 'utf8')) as JsonObject[];
    expect(api.some((m) => m['method'] === 'deep.registerDevice'), 'the extension API lists deep.registerDevice').toBe(true);
    expect(slots.find((m) => m['method'] === 'deep.registerDevice')?.['kit'], 'the hub\'s slot of deep.registerDevice takes device.class@1\'s kit').toBe('device.class@1');
    expect(SENDS * 100, `${SENDS} tilts of 100 carry the marble past its goal ${GOAL}`).toBeGreaterThan(GOAL);
    const evidence = temp();
    const a = played(evidence, (s) => Array.from({ length: SENDS }, (_, k) => s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100) }, sendAt(k))));
    installed(a.r[a.install]!, 'the install');
    presented(a.r[a.shown]!, 'the marble fixture');
    const failures: string[] = [];
    a.sent.forEach((i, k) => { if ('code' in a.r[i]! || 'dropped' in a.r[i]!) failures.push(`bridge send ${k}: ${show(a.r[i])}`); });
    const held = trackOf(a.r[a.track]!, 'the marble\'s track');
    const tilts = on(held, 'tilt');
    if (tilts.length !== SENDS) failures.push(`the tilt control holds ${tilts.length} entries, want the bridge's ${SENDS}`);
    for (const e of tilts) {
      if (e.writer !== 'plugin' || e.plugin !== PLUGIN || e.serial !== null) failures.push(`${named(e)} is not the extension's (writer plugin, plugin ${PLUGIN}, no serial)`);
      if (JSON.stringify(e.value) !== JSON.stringify({ x: 100, y: 0 })) failures.push(`${named(e)} doesn't hold the tilt the bridge sent, {x: 100, y: 0}`);
    }
    const steps = logicOf(a.r[a.logic]!, 'the marble\'s logic');
    if (first(steps, STEPS - 1, 'marble.reached') !== 1) failures.push(`the marble is at ${first(steps, STEPS - 1, 'marble.pos')} at step ${STEPS - 1}, short of its goal ${GOAL}`);
    if (first(steps, STEPS - 1, 'marble.taken') !== SENDS) failures.push(`the marble's logic read ${first(steps, STEPS - 1, 'marble.taken')} tilts, want ${SENDS}`);
    if (!classesListed(a.r[a.registries]!).some((e) => e['name'] === TILT)) failures.push(`with the extension installed device.class@1 doesn't list ${TILT}`);
    none(failures.slice(0, 12), 'the bridge driving the marble');

    const b = new Script();
    const again = b.present(D, marbleDoc(evidence));
    const replay = b.logic(D, STEPS, { track: held.raw });
    const listed = b.call({ call: 'registries' });
    const r2 = runShow(scenario(evidence, { [D]: 'p1' }, b.calls), 'the marble\'s track replayed with the extension off');
    presented(r2[again]!, 'the marble fixture with no extension installed');
    expect(classesListed(r2[listed]!).some((e) => e['name'] === TILT), `with the extension off nothing registers ${TILT}`).toBe(false);
    expect(first(logicOf(r2[replay]!, 'the replay'), STEPS - 1, 'marble.reached'), 'the replay reaches the goal').toBe(1);
    const want = checkpointsOf(a.r[a.logic]!, 'the live run');
    expect(want['marble']?.length ?? 0, `the live run holds full-state checkpoints of the logic item marble: ${show(want, 600)}`).toBeGreaterThan(0);
    expect(checkpointsOf(r2[replay]!, 'the replay'), 'the replay\'s full-state hashes are the live run\'s').toEqual(want);
  }, TIMEOUT);

  it(`${AC} a planted bridge that puts writer you in its payload is still recorded as plugin`, () => {
    const evidence = temp();
    const a = played(evidence, (s) => [s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100), writer: 'you', serial: 7, plugin: 'other', t: 0, seq: 0 }, sendAt(0))]);
    installed(a.r[a.install]!, 'the install');
    const tilts = on(trackOf(a.r[a.track]!, 'the track'), 'tilt');
    expect(tilts.length, `the payload that says writer you is taken as one entry: ${show(a.r[a.sent[0]!])}`).toBe(1);
    const e = tilts[0]!;
    expect([e.writer, e.plugin, e.serial], `${named(e)} is recorded as the extension's, from its connection, with no serial`).toEqual(['plugin', PLUGIN, null]);
    expect(e.t, `${named(e)} is stamped from its arrival, never from the payload's t`).toBeGreaterThanOrEqual(sendAt(0));
  }, TIMEOUT);

  it(`${AC} one that sends a 300 B entry is refused, naming the class`, () => {
    const evidence = temp();
    const a = played(evidence, (s) => [s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100) }, sendAt(0)), s.bridge(PLUGIN, { class: TILT, bytes: hex(new Array<number>(300).fill(1)) }, sendAt(1))]);
    installed(a.r[a.install]!, 'the install');
    const reply = a.r[a.sent[1]!]!;
    expect(typeof reply['code'], `the 300 B entry is refused: ${show(reply)}`).toBe('string');
    expect(names(reply, TILT), `the refusal names the class ${TILT}: ${show(reply)}`).toBe(true);
    expect(on(trackOf(a.r[a.track]!, 'the track'), 'tilt').length, 'the track holds the 4 B entry and not the 300 B one').toBe(1);
  }, TIMEOUT);

  it(`${AC} one that sends while another piece has focus has its entries dropped and counted in device.dropped`, () => {
    const evidence = temp();
    const a = played(evidence, (s) => {
      const out = [s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100) }, sendAt(0)), s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100) }, sendAt(1))];
      s.click([500, 20], sendAt(2), 'p2');
      for (let k = 3; k < 8; k++) out.push(s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100) }, sendAt(k)));
      return out;
    });
    installed(a.r[a.install]!, 'the install');
    const failures: string[] = [];
    a.sent.slice(0, 2).forEach((i, k) => { if ('code' in a.r[i]! || 'dropped' in a.r[i]!) failures.push(`send ${k}, with the marble focused, is not delivered: ${show(a.r[i])}`); });
    a.sent.slice(2).forEach((i, k) => {
      const reply = a.r[i]!;
      const issue = isObject(reply['issue']) ? reply['issue'] : null;
      if (reply['dropped'] !== true) failures.push(`send ${k + 2}, with another piece focused, is not dropped: ${show(reply)}`);
      if (!issue || issue['code'] !== 'device.dropped' || issue['plugin'] !== PLUGIN || issue['class'] !== TILT || issue['count'] !== k + 1) failures.push(`send ${k + 2}: the issue is ${show(issue)}, want device.dropped {plugin: ${PLUGIN}, class: ${TILT}, count: ${k + 1}}`);
    });
    const tilts = on(trackOf(a.r[a.track]!, 'the track'), 'tilt');
    if (tilts.length !== 2) failures.push(`the marble's track holds ${tilts.length} of the bridge's entries, want the 2 sent while it had focus`);
    none(failures, 'the entries sent while another piece has focus');
    expect(obj(a.r[a.shown]!, 'the marble').outcome, 'the marble fixture is presented').toBe('presented');
  }, TIMEOUT);
});
