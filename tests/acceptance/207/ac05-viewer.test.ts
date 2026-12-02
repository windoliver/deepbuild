import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  DOC, P1, P2, P3, Script, TIMEOUT, arr, atSeconds, codeOff, criterion, decodePng, getEvidence, none, obj, on, pagePixel, prebuild, presented, refusedNaming, runShow, scenario, show, str,
  trackOf, useTemp, type Image, type JsonObject,
} from './helpers.ts';
import { COUNTER_WRITES, PAGE, counterProgram, deviceControl, fallbackSlider, piece } from './fixtures.ts';

const CRITERION = "A viewer-class device control read by a driver moves a cursor live and leaves the golden and the export without it; a logic item that declares it as a read is refused at check, naming the read";
const AC = criterion(5, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(5);
const CLASS = 'touches@1';
const CONTROL = 'finger';
const AT: [number, number] = [120, 360];
const MID = PAGE[1] / 2;
const BAND: JsonObject = { id: 'band', kind: 'rect@1', name: 'Band', role: 'part', order: 'a1band', params: { box: [0, 0, PAGE[0], PAGE[1] / 4], paint: { fill: { role: 'ink' } } } };
const cursorDoc = (evidence: string, reads?: string[], cls: 'document' | 'viewer' = 'viewer'): JsonObject => piece(evidence, {
  title: 'cursor', span: '2s',
  controls: { [CONTROL]: deviceControl(CLASS, { cls, fallback: 'aim', label: 'Finger' }), aim: fallbackSlider('Aim') },
  items: [...(reads ? [] : [BAND]), { id: 'cursor', kind: 'rect@1', name: 'Cursor', role: 'part', order: 'a2', params: { box: [-4, 0, 8, PAGE[1]], paint: { fill: { role: 'accent' } } }, at: { pos: [-64, 0, 0] } }],
  ...(reads ? { rules: { id: 'peek', program: counterProgram(), reads, writes: COUNTER_WRITES } } : { drivers: { cursor_x: { target: 'items/cursor/at/pos/0', expr: 'x / 64', vars: { x: `controls/${CONTROL}/value/contacts/0/x` }, fallback: -64 } } }),
});
const finger = (x: number): JsonObject => ({ count: 1, contacts: [{ id: 1, phase: 0, x: x * 64, y: MID * 64, pressure: 20_000 }] });
const image = (evidence: string, reply: JsonObject, what: string): Image => {
  const snap = reply['snapshot'] ?? arr(reply['snapshots'], `${what}: snapshots (${show(reply, 600)})`)[0];
  return decodePng(getEvidence(evidence, str(obj(snap, `${what}: its snapshot (${show(reply, 600)})`)['sha256'], `${what}: sha256`), what));
};

describe(`${AC} a viewer-class device control is session state`, () => {
  it(`${AC} a viewer-class device control read by a driver moves a cursor live and leaves the golden and the export without it`, () => {
    const evidence = temp();
    const out = join(temp(), 'frames');
    const s = new Script();
    const shown = s.present(D, cursorDoc(evidence));
    const golden = s.call({ call: 'eval', doc: D, t: atSeconds(1), pixels: true }, 2);
    s.device(CLASS, finger(AT[0]), atSeconds(0.5));
    const live1 = s.call({ call: 'view', panel: 'p1' });
    s.device(CLASS, finger(AT[1]), atSeconds(1));
    const live2 = s.call({ call: 'view', panel: 'p1' });
    const after = s.call({ call: 'eval', doc: D, t: atSeconds(1), pixels: true });
    const track = s.track(D);
    const exported = s.call({ call: 'export', doc: D, out, video: { codec: 'png_seq' }, frame_rate: [4, 1] });
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), 'the cursor driven by a viewer finger');
    presented(r[shown]!, 'the cursor fixture');
    const g = image(evidence, r[golden]!, 'the golden before any touch');
    const at = (im: Image, x: number): [number, number, number] => pagePixel(im, PAGE, [x, MID]);
    const failures: string[] = [];
    const l1 = image(evidence, r[live1]!, 'the live view with the finger at 120 px');
    const l2 = image(evidence, r[live2]!, 'the live view with the finger at 360 px');
    if (codeOff(at(l1, AT[0]), at(g, AT[0])) <= 40) failures.push(`the live view with the finger at ${AT[0]} px shows ${show(at(l1, AT[0]))} there, the golden's own ${show(at(g, AT[0]))}: no cursor`);
    if (codeOff(at(l1, AT[1]), at(g, AT[1])) > 3) failures.push(`the live view with the finger at ${AT[0]} px differs from the golden at ${AT[1]} px`);
    if (codeOff(at(l2, AT[1]), at(g, AT[1])) <= 40) failures.push(`the live view with the finger moved to ${AT[1]} px shows no cursor there: the cursor doesn't move live`);
    if (codeOff(at(l2, AT[0]), at(g, AT[0])) > 3) failures.push(`the live view with the finger moved to ${AT[1]} px still differs from the golden at ${AT[0]} px`);
    const g2 = image(evidence, r[after]!, 'the golden after the touches');
    for (const x of AT) if (codeOff(at(g2, x), at(g, x)) > 3) failures.push(`the golden at 1 s after the touches differs from the golden before them at ${x} px: ${show(at(g2, x))}, not ${show(at(g, x))}`);
    const held = on(trackOf(r[track]!, 'the track'), CONTROL);
    if (held.length) failures.push(`the viewer-class control ${CONTROL} put ${held.length} entries on the input track`);
    const e = r[exported]!;
    if (e['outcome'] !== 'exported') failures.push(`the export is ${String(e['outcome'])}: ${show(e, 800)}`);
    const files = e['outcome'] === 'exported' ? readdirSync(out).filter((f) => f.toLowerCase().endsWith('.png')).sort() : [];
    if (e['outcome'] === 'exported' && files.length === 0) failures.push('the export wrote no frame');
    files.forEach((f, k) => {
      const im = decodePng(readFileSync(join(out, f)));
      for (const x of AT) if (codeOff(at(im, x), at(g, x)) > 3) failures.push(`export frame ${k} differs from the golden at ${x} px, where the cursor was drawn live: ${show(at(im, x))}`);
    });
    none(failures.slice(0, 12), 'the cursor live, in the golden and in the export');
  }, TIMEOUT);

  it(`${AC} a logic item that declares it as a read is refused at check, naming the read`, () => {
    const evidence = temp();
    const s = new Script();
    const fallback = s.present(DOC(51), cursorDoc(evidence, ['aim']));
    const document = s.present(DOC(53), cursorDoc(evidence, [CONTROL], 'document'));
    const viewer = s.present(DOC(52), cursorDoc(evidence, [CONTROL]));
    const r = runShow(scenario(evidence, { [DOC(51)]: 'p1', [DOC(53)]: 'p2', [DOC(52)]: 'p3' }, s.calls, { panels: { p1: P1, p2: P2, p3: P3 } }), 'three logic reads');
    presented(r[fallback]!, 'the cursor fixture whose logic item reads the slider aim');
    presented(r[document]!, `the same fixture whose ${CONTROL} is of class document, read by its logic item`);
    none(refusedNaming(r[viewer]!, '', `the cursor fixture whose logic item reads the viewer-class ${CONTROL}`, CONTROL), 'the refusal at check');
  }, TIMEOUT);
});
