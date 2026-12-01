import { describe, expect, it } from 'vitest';
import {
  DOC, STEP, Script, TIMEOUT, arr, atSeconds, binOf, criterion, first, isObject, logicOf, names, none, obj, on, prebuild, presented, refusedNaming, runShow, runShowWith, scenario,
  show, trackOf, useTemp, type JsonObject,
} from './helpers.ts';
import { COUNTER_WRITES, GRIP, GRIP_RANGE, PLUGIN, counterProgram, deviceControl, fallbackSlider, gripBytes, gripDeclaration, manifestFor, piece } from './fixtures.ts';

const CRITERION = "A test plug-in's own class ext.test.grip@1 of 200 B passes the class kit at install with a fixture recorded from its bridge, and one of 257 B is refused, naming the cap; a document whose device control reads ext.test.grip@1 from that plug-in opens on a build without it, its control taking no entries, while one reading motion@1 on a build without that backend is refused with module_missing; and a planted class kit that skips a plug-in class's range check admits a bridge entry outside the grip range it declares and fails, naming the field";
const AC = criterion(9, CRITERION);

prebuild('deep-show', 'no-motion');
const temp = useTemp();

const D = DOC(9);
const PLANTED = 'input_class_kit_skips_range';
const gripDoc = (evidence: string, cls = GRIP, from: string | undefined = PLUGIN): JsonObject => piece(evidence, {
  title: 'grip', controls: { grip: deviceControl(cls, from ? { from, fallback: 'squeeze' } : { fallback: 'squeeze' }), squeeze: fallbackSlider('Squeeze') },
  rules: { id: 'hand', program: counterProgram(), reads: ['grip'], writes: COUNTER_WRITES },
});
function install(bytes: number): JsonObject {
  const s = new Script();
  const i = s.install(PLUGIN, manifestFor({ [GRIP]: gripDeclaration(bytes) }), 2);
  const listed = s.call({ call: 'registries' });
  const r = runShow({ evidence: temp(), calls: s.calls }, `the install of ${GRIP} at ${bytes} B`);
  return { ...r[i]!, listed: r[listed]! };
}

function rangeFailures(planted?: string): string[] {
  const evidence = temp();
  const s = new Script();
  const i = s.install(PLUGIN, manifestFor({ [GRIP]: gripDeclaration(200) }), 2);
  const shown = s.present(D, gripDoc(evidence));
  s.click([20, 20], atSeconds(0.5));
  const inside = s.bridge(PLUGIN, { class: GRIP, bytes: gripBytes(GRIP_RANGE[1]) }, atSeconds(1) + STEP / 2);
  const outside = s.bridge(PLUGIN, { class: GRIP, bytes: gripBytes(5000) }, atSeconds(1.5) + STEP / 2);
  const track = s.track(D);
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), `a grip inside and outside its range${planted ? ` on the planted ${planted}` : ''}`, planted);
  expect(r[i]!['installed'], `${GRIP} installs: ${show(r[i])}`).toBe(true);
  presented(r[shown]!, 'the grip piece');
  const failures: string[] = [];
  if ('code' in r[inside]! || !isObject(r[inside]!['entry'])) failures.push(`the grip of force ${GRIP_RANGE[1]}, at the top of its range, is not taken: ${show(r[inside])}`);
  const refused = r[outside]!;
  if (typeof refused['code'] !== 'string' || !names(refused, 'force')) failures.push(`the bridge entry of force 5000, outside the range [${GRIP_RANGE.join(', ')}] ${GRIP} declares for its field force, is admitted: ${show(refused, 400)}`);
  const held = on(trackOf(r[track]!, 'the grip\'s track'), 'grip');
  if (held.length !== 1) failures.push(`the grip control holds ${held.length} entries, want only the one inside the range of the field force`);
  return failures;
}

describe(`${AC} an extension's own device class`, () => {
  it(`${AC} a test plug-in's own class ext.test.grip@1 of 200 B passes the class kit at install with a fixture recorded from its bridge, and one of 257 B is refused, naming the cap`, () => {
    const ok = install(200);
    expect(ok['installed'], `${GRIP} of 200 B installs: ${show(ok, 800)}`).toBe(true);
    const devices = arr(ok['devices'], `the install's devices (${show(ok, 600)})`).filter(isObject);
    const grip = devices.find((d) => d['class'] === GRIP);
    const kit = obj(grip?.['kit'], `${GRIP}'s class kit result at install (${show(devices, 600)})`);
    expect(kit['verdict'], `${GRIP} passes the class kit with the fixture recorded from its bridge: ${show(kit, 600)}`).toBe('PASS');
    const row = arr(obj(ok['listed'], 'registries')['registries'], 'registries').filter(isObject).find((o) => o['name'] === 'device.class@1');
    const listed = (row && Array.isArray(row['entries']) ? row['entries'] : []).filter(isObject).find((e) => e['name'] === GRIP);
    expect(listed && names(listed, PLUGIN), `device.class@1 lists ${GRIP} as the extension ${PLUGIN}'s: ${show(listed, 600)}`).toBe(true);
    const wide = install(257);
    expect(wide['installed'] === true, `${GRIP} of 257 B is refused at install: ${show(wide, 800)}`).toBe(false);
    expect(typeof wide['code'] === 'string' && names(wide, '256'), `the refusal names the cap, 256 B: ${show(wide, 800)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC} a document whose device control reads ext.test.grip@1 from that plug-in opens on a build without it, its control taking no entries, while one reading motion@1 on a build without that backend is refused with module_missing`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, gripDoc(evidence));
    s.click([20, 20], atSeconds(0.5));
    const sent = s.bridge(PLUGIN, { class: GRIP, bytes: gripBytes(500) }, atSeconds(1));
    const track = s.track(D);
    const logic = s.logic(D, 120);
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), `the grip piece with no extension ${PLUGIN} installed`);
    presented(r[shown]!, `the grip piece on a build without the extension ${PLUGIN}`);
    const failures: string[] = [];
    if (!('code' in r[sent]!)) failures.push(`a send from the extension ${PLUGIN}, which isn't installed, is taken: ${show(r[sent])}`);
    if (on(trackOf(r[track]!, 'the track'), 'grip').length) failures.push('the grip control took entries with no extension installed');
    if (first(logicOf(r[logic]!, 'the grip\'s logic'), 119, 'hand.taken') !== 0) failures.push('the grip\'s logic read entries with no extension installed');
    none(failures, 'the grip piece without its extension');
    const t = new Script();
    const motion = t.present(DOC(91), gripDoc(evidence, 'motion@1', undefined));
    const r2 = runShowWith(binOf('no-motion'), scenario(evidence, { [DOC(91)]: 'p1' }, t.calls), 'a motion@1 control on the build without the motion backend');
    none(refusedNaming(r2[motion]!, 'module_missing', 'the document reading motion@1 on the build without its backend', 'motion@1'), 'the refusal');
  }, TIMEOUT);

  it(`${AC} a planted class kit that skips a plug-in class's range check admits a bridge entry outside the grip range it declares and fails, naming the field`, () => {
    none(rangeFailures(), 'the grip range held');
    const failures = rangeFailures(PLANTED);
    expect(failures.some((f) => names(f, 'force') && f.includes('admitted')), `the planted ${PLANTED} admits the grip outside its range and fails, naming the field force: ${show(failures)}`).toBe(true);
  }, TIMEOUT);
});
