import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AC, ID, LOOK, REPO, angle, apng, around, decodePng, document, expectClean, fixtureBytes, fl, geometry, inconclusive, inked, isObject, item, label, line,
  lines, obj, outlineOf, putStore, ramp, sameOutline, sha256, shown, useRender, type JsonObject, type JsonValue,
} from './helpers.ts';

const bins = useRender();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '228');
const TASTE = join(HERE, 'TASTE.json');
const NAMES = ['pythagoras-before.png', 'pythagoras-after.png', 'triangle-moving.apng'] as const;
type Name = (typeof NAMES)[number];
const SIZE: [number, number] = [960, 540];
const ANNOTATIONS = ['brace-a', 'brace-b', 'corner', 'result-box', 'wrong-cross'] as const;
const FOLLOW_THE_TRIANGLE = ['brace-a', 'brace-b', 'corner'];
const SIDES = ['leg-a', 'leg-b', 'hyp'];
const RECORDED = Array.from({ length: 21 }, (_, k) => k / 20);

function pythagoras(): JsonObject {
  const vector = (id: string, order: string, file: string, size: [number, number], alt: string, pos: [number, number]): JsonObject =>
    item(id, 'vector@1', order, { src: putStore(bins.dir(), fixtureBytes(file)), size, colors: { '#000000': 'ink' }, alt }, { pos: [pos[0], pos[1], 0] });
  return document('pythagoras-still', 'A right triangle and its theorem', SIZE, [
    line('leg-a', 'a1', [200, 400], [440, 400]),
    line('leg-b', 'a2', [200, 400], [200, 220]),
    line('hyp', 'a3', [440, 400], [200, 220]),
    label('label-a', 'a4', 'a'),
    label('label-b', 'a5', 'b'),
    around('brace-a', 'a6', { target: 'leg-a', shape: 'brace', label: 'label-a' }),
    around('brace-b', 'a7', { target: 'leg-b', shape: 'brace', side: 'left', label: 'label-b' }),
    angle('corner', 'a8', { a: 'leg-a', b: 'leg-b', mark: 'elbow', radius: 18 }),
    vector('formula', 'b1', 'pythagoras.svg', [320, 80], 'a^2 + b^2 = c^2', [580, 140]),
    around('result-box', 'b2', { target: 'formula', shape: 'box', gap: 8, radius: 6 }),
    vector('wrong', 'b3', 'wrong-step.svg', [240, 72], 'a + b = c', [580, 300]),
    around('wrong-cross', 'b4', { target: 'wrong', shape: 'cross' }),
  ], {
    channels: Object.fromEntries(SIDES.flatMap((id) => [
      [`${id}-x`, ramp(`items/${id}/at/pos/0`, [[0, 0], [1, 80]])],
      [`${id}-y`, ramp(`items/${id}/at/pos/1`, [[0, 0], [1, -60]])],
    ])),
  });
}

function frames(doc: JsonObject, seconds: number[], name: string): Buffer[] {
  const inputs = seconds.map((s, k) => ({ out: join(bins.dir(), `${name}-${k}.png`), doc, look: LOOK, store: bins.dir(), t: fl(s) }));
  const answers = lines(bins.debug(), 'raster', inputs);
  return inputs.map((input, k) => {
    expect(answers[k]!['ok'], `raster draws ${name} at ${seconds[k]} s: ${shown(answers[k])}`).toBe(true);
    const bytes = readFileSync(input.out);
    const image = decodePng(bytes);
    expect([image.width, image.height], `${name} at ${seconds[k]} s: the PNG is the document's size`).toEqual(SIZE);
    expect(inked(image), `${name} at ${seconds[k]} s: the frame carries ink beside its ground`).toBeGreaterThan(0);
    return bytes;
  });
}

describe(`${AC[6]} the Pythagoras still, before and after the triangle moves, and the one taste call on it`, () => {
  it(`${AC[6]} the run draws the still with braces, a boxed result, a crossed-out step and an angle mark before and after the triangle moves, records the move, and the call recorded on exactly those pictures says they look right`, () => {
    const others = readdirSync(HERE).filter((f) => f.endsWith('.ts') && f !== 'ac6-taste.test.ts');
    const readers = others.filter((f) => { const s = readFileSync(join(HERE, f), 'utf8'); return s.includes('TASTE.json') || s.includes('\'raster\''); });
    expect(readers, 'no other file of this suite draws a picture or reads the taste call').toEqual([]);

    const doc = pythagoras();
    expectClean(bins.debug(), [doc], bins.dir());
    const asked = ANNOTATIONS.flatMap((id) => [{ doc, item: id, t: 0 }, { doc, item: id, t: fl(1) }]);
    const drawn = geometry(bins.debug(), bins.dir(), asked);
    ANNOTATIONS.forEach((id, k) => {
      const [before, after] = [outlineOf(drawn[2 * k]!), outlineOf(drawn[2 * k + 1]!)];
      if (FOLLOW_THE_TRIANGLE.includes(id)) expect(sameOutline(before, after), `${id} follows the triangle: its outline after the move is another than before`).toBe(false);
    });

    const [before, after] = frames(doc, [0, 1], 'still');
    expect(before!.equals(after!), 'the still after the triangle moves is another picture than before').toBe(false);
    const moving = apng(frames(doc, RECORDED, 'moving'), 50);
    mkdirSync(SHOTS, { recursive: true });
    copyFileSync(join(bins.dir(), 'still-0.png'), join(SHOTS, NAMES[0]));
    copyFileSync(join(bins.dir(), 'still-1.png'), join(SHOTS, NAMES[1]));
    writeFileSync(join(SHOTS, NAMES[2]), moving);
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(readFileSync(join(SHOTS, n)))])) as Record<Name, string>;
    const listed = NAMES.map((n) => `  ${join('target', 'acceptance', '228', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID[6]}: pictures drawn in this run from the canvas's own frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/228/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(228);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID[6]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${shown(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${shown(maker)}`).toBe(true);
    expect(isObject(call['screenshots']), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = call['screenshots'] as JsonObject;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${shown(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${ID[6]}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  });
});
