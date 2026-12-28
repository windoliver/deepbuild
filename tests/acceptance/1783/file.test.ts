import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, present } from '../501/helpers.ts';
import { onReferenceMac, useTemp, type ExrPart, type JsonObject, type JsonValue } from '../1635/helpers.ts';
import { box, unlit } from '../419/helpers.ts';
import { AC, exported, exrExport, idAt, manifestOf, onePart, PX_PER_M, readHeader, runShow, scene, SIZE } from './helpers.ts';

const SEATS: [string, number, string][] = [['seat-c', 1.25, 'a006'], ['seat-b', 0, 'a004'], ['seat-a', -1.25, 'a005']];
const MATTES: JsonObject[] = [{ name: 'pair', items: ['seat-a', 'seat-c'] }, { name: 'red', material: 'm-red' }];
const ROW = SIZE[1] / 2;
const columnOf = (x: number): number => SIZE[0] / 2 + Math.round(x * PX_PER_M);

function threeSeats(evidence: string, size?: [number, number]): JsonObject {
  const items: Record<string, JsonObject> = { 'm-red': unlit([1, 0, 0]), 'm-blue': unlit([0, 0, 1]) };
  for (const [id, x, order] of SEATS) items[id] = box([1, 1, 0.2], [x, 0, 0], { name: 'Seat', order, material: id === 'seat-b' ? 'm-red' : 'm-blue' });
  return scene(evidence, 'three seats', items, size ? { size } : {});
}

function exportSeats(dir: string, planted?: string): { reply: JsonObject; out: string } {
  const out = join(dir, 'seats.exr');
  const [, reply] = runShow(dir, [present(DOC.a, threeSeats(join(dir, 'evidence'))), exrExport(DOC.a, out, { mattes: MATTES })], planted);
  return { reply: reply!, out };
}

function holdsManifest(part: ExrPart, out: string): void {
  const manifest = manifestOf(out);
  for (const [id, x] of SEATS) {
    const v = idAt(part, columnOf(x), ROW);
    const named = manifest.ids[String(v)];
    if (named !== id) expect.fail(`the ID layer's value ${v} at (${columnOf(x)}, ${ROW}), inside ${id}, looks up to ${JSON.stringify(named)} in the manifest`);
  }
  expect(manifest.mattes, 'each matte reads back from the manifest with its members as written').toEqual(MATTES);
}

const NINE: JsonObject[] = Array.from({ length: 9 }, (_, i) => ({ name: `m${i + 1}`, items: ['seat-a'] }));
const UNKNOWN = 'seat-z';

function names(reply: JsonValue, named: string): boolean {
  if (typeof reply === 'number') return String(reply) === named;
  if (typeof reply === 'string') return new RegExp(`\\b${named}\\b`).test(reply);
  if (Array.isArray(reply)) return reply.some((v) => names(v, named));
  return reply !== null && typeof reply === 'object' && Object.values(reply).some((v) => names(v, named));
}

function refusedAtCheck(reply: JsonObject, out: string, named: string, what: string): void {
  expect(reply['outcome'], `${what} is refused at check: ${JSON.stringify(reply).slice(0, 1500)}`).toBe('refused');
  expect(names(reply, named), `${what}: the refusal names ${named}: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  expect(Number(reply['frames_drawn'] ?? 0), `${what}: no frame is drawn`).toBe(0);
  expect(existsSync(out), `${what}: nothing is written at ${out}`).toBe(false);
}

describe('the exr file: its ID manifest, its windows, and the mattes check refuses', () => {
  const temp = useTemp();

  it(`${AC[5]} on a three-item still the ID layer's value inside each item looks up in the manifest to that item, and each matte's members read back as written`, () => {
    onReferenceMac();
    const dir = temp();
    const { reply, out } = exportSeats(dir);
    exported(reply, 'the three-seat still');
    holdsManifest(onePart(out, dir), out);
  }, 7_200_000);

  it(`${AC[5]} planted manifest_by_document_order fails, naming the wrong item at a pixel`, () => {
    onReferenceMac();
    const dir = temp();
    expect(() => {
      const { reply, out } = exportSeats(dir, 'manifest_by_document_order');
      exported(reply, 'the three-seat still');
      holdsManifest(onePart(out, dir), out);
    }).toThrow(/looks up to/);
  }, 7_200_000);

  it(`${AC[5]} planted manifest_lacks_value: the export's independent reader fails the file, naming the ID-layer value the manifest lacks`, () => {
    onReferenceMac();
    const plain = temp();
    const { reply: good, out } = exportSeats(plain);
    exported(good, 'the three-seat still');
    const part = onePart(out, plain);
    const values = SEATS.map(([, x]) => idAt(part, columnOf(x), ROW));
    const { reply } = exportSeats(temp(), 'manifest_lacks_value');
    expect(reply['outcome'], `the export with a value missing from its manifest fails its reader: ${JSON.stringify(reply).slice(0, 1500)}`).toBe('failed');
    expect(values.some((v) => names(reply, String(v))), `the failure names one of the ID-layer values ${values.join(', ')}: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  }, 7_200_000);

  it(`${AC[7]} a 257 × 129 exr export reads back with its data window and display window both from (0, 0) to (256, 128)`, () => {
    onReferenceMac();
    const dir = temp();
    const size: [number, number] = [257, 129];
    const out = join(dir, 'wide.exr');
    const [, reply] = runShow(dir, [present(DOC.a, threeSeats(join(dir, 'evidence'), size)), exrExport(DOC.a, out, { size })]);
    exported(reply!, 'the 257 × 129 still');
    const header = readHeader(out);
    expect(header.dataWindow, 'the data window is (0, 0) to (256, 128)').toEqual([[0, 0], [256, 128]]);
    expect(header.displayWindow, 'the display window is (0, 0) to (256, 128)').toEqual([[0, 0], [256, 128]]);
  }, 7_200_000);

  it(`${AC[8]} an export with nine mattes is refused at check naming the count, and one whose matte names an item the document lacks is refused naming it, neither drawing a frame`, () => {
    onReferenceMac();
    const dir = temp();
    const nine = join(dir, 'nine.exr');
    const unknown = join(dir, 'unknown.exr');
    const [, nined, unknowned] = runShow(dir, [
      present(DOC.a, threeSeats(join(dir, 'evidence'))),
      exrExport(DOC.a, nine, { mattes: NINE }),
      exrExport(DOC.a, unknown, { mattes: [{ name: 'ghost', items: [UNKNOWN] }] }),
    ]);
    refusedAtCheck(nined!, nine, '9', 'nine mattes');
    refusedAtCheck(unknowned!, unknown, UNKNOWN, `a matte naming ${UNKNOWN}`);
  }, 7_200_000);
});
