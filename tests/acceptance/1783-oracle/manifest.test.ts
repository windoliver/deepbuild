import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, present } from '../501/helpers.ts';
import { onReferenceMac, useTemp, type ExrPart, type JsonObject, type JsonValue } from '../1635/helpers.ts';
import { box, unlit } from '../419/helpers.ts';
import { AC, channelsUnder, exported, exrExport, idAt, manifestOf, onePart, PX_PER_M, runShow, scene, SIZE } from '../1783/helpers.ts';

interface Chair { id: string; name: string; x: number; order: string; material: string }

const CHAIRS: Chair[] = [
  { id: '42', name: 'Chair "front"', x: 1.25, order: 'b003', material: 'm-oak' },
  { id: 'x_7', name: 'Chair\\back', x: -1.25, order: 'b002', material: 'm-oak' },
  { id: 'hall.chair-2', name: '/stage/chair — 椅子', x: 0, order: 'b001', material: 'm-ash' },
];
const MATTES: JsonObject[] = [{ name: 'row2seat10', items: ['x_7', '42'] }, { name: '2026', material: 'm-ash' }];
const ROW = SIZE[1] / 2;
const columnOf = (x: number): number => SIZE[0] / 2 + Math.round(x * PX_PER_M);

function threeChairs(evidence: string): JsonObject {
  const items: Record<string, JsonObject> = { 'm-oak': unlit([0.6, 0.4, 0.2]), 'm-ash': unlit([0.9, 0.9, 0.8]) };
  for (const c of CHAIRS) items[c.id] = box([0.75, 0.75, 0.2], [c.x, 0, 0], { name: c.name, order: c.order, material: c.material });
  return scene(evidence, 'three chairs', items);
}

function exportChairs(dir: string, planted?: string): { reply: JsonObject; out: string } {
  const out = join(dir, 'chairs.exr');
  const [, reply] = runShow(dir, [present(DOC.a, threeChairs(join(dir, 'evidence'))), exrExport(DOC.a, out, { mattes: MATTES })], planted);
  return { reply: reply!, out };
}

function eachChairLooksUpToItself(part: ExrPart, out: string): void {
  const { ids } = manifestOf(out);
  for (const c of CHAIRS) {
    const v = idAt(part, columnOf(c.x), ROW);
    const named = ids[String(v)];
    if (named !== c.id) expect.fail(`the ID layer's value ${v} at (${columnOf(c.x)}, ${ROW}), inside ${c.id}, looks up to ${JSON.stringify(named)} in the manifest`);
  }
}

function eachMatteReadsBackAsWritten(part: ExrPart, out: string): void {
  expect(manifestOf(out).mattes, 'each matte reads back from the manifest with its name and members as written').toEqual(MATTES);
  for (const m of MATTES) channelsUnder(part, `matte.${String(m['name'])}`);
}

function namesNumber(reply: JsonValue, n: number): boolean {
  if (typeof reply === 'number') return reply === n;
  if (typeof reply === 'string') return new RegExp(`(^|[^0-9.])${n}([^0-9]|$)`).test(reply);
  if (Array.isArray(reply)) return reply.some((v) => namesNumber(v, n));
  return reply !== null && typeof reply === 'object' && Object.values(reply).some((v) => namesNumber(v, n));
}

describe('the ID manifest in an exr export, read back through the pinned reader: the upstream manifest cases as ours', () => {
  const temp = useTemp();

  it(`${AC[5]} three items whose IDs use a dot, a dash, an underscore and digits alone, under display names JSON must escape, each look up from the ID layer's value inside them to their own ID, and each matte reads back with its name, digits included, and its members as written`, () => {
    onReferenceMac();
    const dir = temp();
    const { reply, out } = exportChairs(dir);
    exported(reply, 'the three-chair still');
    const part = onePart(out, dir);
    eachChairLooksUpToItself(part, out);
    eachMatteReadsBackAsWritten(part, out);
  }, 7_200_000);

  it(`${AC[5]} planted manifest_by_document_order names the wrong item at one of the three chairs and fails`, () => {
    onReferenceMac();
    const dir = temp();
    expect(() => {
      const { reply, out } = exportChairs(dir, 'manifest_by_document_order');
      exported(reply, 'the three-chair still');
      eachChairLooksUpToItself(onePart(out, dir), out);
    }).toThrow(/looks up to/);
  }, 7_200_000);

  it(`${AC[5]} planted manifest_lacks_value, a manifest cut short of one value: the export's independent reader fails the file, naming the ID-layer value it lacks`, () => {
    onReferenceMac();
    const plain = temp();
    const { reply: good, out } = exportChairs(plain);
    exported(good, 'the three-chair still');
    const part = onePart(out, plain);
    const values = CHAIRS.map((c) => idAt(part, columnOf(c.x), ROW));
    const { reply } = exportChairs(temp(), 'manifest_lacks_value');
    expect(reply['outcome'], `the export whose manifest lacks a value fails its reader: ${JSON.stringify(reply).slice(0, 1500)}`).toBe('failed');
    expect(values.some((v) => namesNumber(reply, v)), `the failure names one of the ID-layer values ${values.join(', ')}: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  }, 7_200_000);
});
