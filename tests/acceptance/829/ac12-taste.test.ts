import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parallelCard, spread } from './cards.ts';
import {
  REPO, apng, dieline, docId, filesUnder, inconclusive, isObject, obj, pngSizeOf, popupDocument, presented, receiptOf, run, scenario, seconds, sha256, show, shown, snapshotOf, useShow,
  type JsonObject, type JsonValue,
} from './helpers.ts';

const AC12 = 'AC12 #829.73046235';
const ID = '#829.73046235';
const bins = useShow();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '829');
const TASTE = join(HERE, 'TASTE.json');
const STILLS = [0, 90, 180] as const;
const NAMES = ['spread-0.png', 'spread-90.png', 'spread-180.png', 'sheet-1.svg', 'order.svg', 'spread-opening.apng'] as const;
type Name = (typeof NAMES)[number];
const SIZE: [number, number] = [960, 540];
const RECORDED = [...Array.from({ length: 19 }, (_, k) => k * 10), ...Array.from({ length: 18 }, (_, k) => 170 - k * 10)];
const DOC = docId(1);
const frame = (angle: number): JsonObject => ({ call: 'eval', doc: DOC, t: seconds(angle), pixels: true });

describe(`${AC12} the spread with a glued card, its dieline sheets, and the one taste call on them`, () => {
  it(`${AC12} the run draws the spread at 0°, 90° and 180° with a glued card from the canvas's own frames, takes the dieline sheets from the exported file, records the spread opening and the card folding flat, and the call recorded on exactly those pictures says they look right`, () => {
    const others = readdirSync(HERE).filter((f) => f.endsWith('.ts') && f !== 'ac12-taste.test.ts');
    const readers = others.filter((f) => { const s = readFileSync(join(HERE, f), 'utf8'); return s.includes('TASTE.json') || s.includes('pixels: true'); });
    expect(readers, 'no other file of this suite asks for a picture or reads the taste call').toEqual([]);

    const evidence = bins.folder();
    const out = join(bins.folder(), 'card');
    const drawn = popupDocument('A spread with a glued card', [spread('book', (left, right) => [parallelCard(left, right)])], evidence, undefined, {
      size: SIZE, camera: 'cam', requires: { modules: { popup: '^1', scene3d: '^1' } },
    });
    const items = drawn.document['items'] as JsonObject;
    items['cam'] = { id: 'cam', name: 'cam', order: 'b0001', kind: 'camera@1', params: { projection: 'orthographic', target: [0, 0, 0], orbit: { azimuth: 30, elevation: 35, distance: 2 }, view_width: 0.9 } };
    items['sun'] = { id: 'sun', name: 'sun', order: 'b0002', kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false, angle: 0.53 }, at: { rot: [-50, 30, 0] } };
    const [shownReply, exported, ...frames] = run(bins.debug(), scenario(evidence, [DOC], [
      show(DOC, drawn.document), dieline(DOC, out, { format: 'svg' }), ...STILLS.map(frame), ...RECORDED.map(frame),
    ]), 'the spread with a glued card');
    presented(shownReply!, 'the spread with a glued card');
    const receipt = receiptOf(exported!, 'the card\'s dieline export');
    expect(receipt.sheets.length, 'one card fits one sheet').toBe(1);
    const sheets = filesUnder(out).filter((name) => name.endsWith('.svg'));
    expect(sheets.length, 'the export wrote the sheet and the order page').toBe(2);

    const pictures = frames.map((reply, k) => snapshotOf(evidence, reply, `the frame at ${k < STILLS.length ? STILLS[k] : RECORDED[k - STILLS.length]}°`));
    pictures.forEach((picture, k) => expect(pngSizeOf(picture, `frame ${k}`), `frame ${k} is the document's size`).toEqual(SIZE));
    const stills = pictures.slice(0, STILLS.length);
    expect(new Set(stills.map(sha256)).size, 'the spread at 0°, 90° and 180° gives three different pictures').toBe(STILLS.length);
    const recorded = pictures.slice(STILLS.length);
    expect(recorded.filter((picture, k) => k > 0 && picture.equals(recorded[k - 1]!)).length, 'each frame of the recording differs from the one before, as the spread turns 10° between them').toBe(0);

    mkdirSync(SHOTS, { recursive: true });
    stills.forEach((picture, k) => writeFileSync(join(SHOTS, NAMES[k]!), picture));
    copyFileSync(join(out, sheets[0]!), join(SHOTS, 'sheet-1.svg'));
    copyFileSync(join(out, sheets[1]!), join(SHOTS, 'order.svg'));
    writeFileSync(join(SHOTS, 'spread-opening.apng'), apng(recorded, 120));
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(readFileSync(join(SHOTS, n)))])) as Record<Name, string>;
    const listed = NAMES.map((n) => `  ${join('target', 'acceptance', '829', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: pictures taken in this run from the canvas's own frames and the exported file:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/829/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(829);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${shown(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${shown(maker)}`).toBe(true);
    expect(isObject(call['screenshots']), 'TASTE.json: screenshots, by name').toBe(true);
    const named = call['screenshots'] as JsonObject;
    expect(Object.keys(named).sort(), 'TASTE.json names the three stills, the sheet, the order page and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => named[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${shown(named[n])}, taken ${hashes[n]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  });
});
