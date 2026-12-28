import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { FLICKS, FUEL_CAP, pieceOf, programBytes, REPO, type BudgetClass, type JsonObject, type Program } from '../546-redraft-5364b/surface.ts';

const GALLERY = join(REPO, 'crates', 'deep-show', 'gallery');
const guideStamp = readFileSync(join(GALLERY, 'paint-stamp.wasm'));
const guideFixture = /```json fixture paint_stamp_rings\n(.+)\n```/.exec(readFileSync(join(GALLERY, 'logic.md'), 'utf8'))?.[1];

export const GRID = 96;
export const CENTRE = 48 * GRID + 48;

const leb = (n: number): number[] => {
  expect(n >= 128 && n < 16384, `${n} takes two LEB bytes`).toBe(true);
  return [(n & 0x7f) | 0x80, n >> 7];
};

function constantReplaced(bytes: Buffer, from: number, to: number): Buffer {
  const find = Buffer.from([0x41, ...leb(from), 0x0b]);
  const at = bytes.indexOf(find);
  expect(at, `the guide's stamp holds (i32.const ${from}) as a global's value`).toBeGreaterThanOrEqual(0);
  expect(bytes.indexOf(find, at + 1), `the guide's stamp holds (i32.const ${from}) once`).toBe(-1);
  const out = Buffer.from(bytes);
  Buffer.from([0x41, ...leb(to), 0x0b]).copy(out, at);
  return out;
}

export const GUIDE_SHARE = 900;
export const GUIDE_RADIUS2 = 1100;

export function stampSized(share: number, radius2: number): Program {
  let bytes: Buffer = guideStamp;
  if (share !== GUIDE_SHARE) bytes = constantReplaced(bytes, GUIDE_SHARE, share);
  if (radius2 !== GUIDE_RADIUS2) bytes = constantReplaced(bytes, GUIDE_RADIUS2, radius2);
  return programBytes(bytes);
}

export function stampPiece(cls: BudgetClass, hz: number, program: Program): JsonObject {
  expect(guideFixture, "the guide holds its paint_stamp_rings fixture").toBeDefined();
  const fixture = JSON.parse(guideFixture!) as { controls: JsonObject; item: { params: JsonObject } };
  const params: JsonObject = { ...fixture.item.params, program: program.sha, step_rate: hz, budget: { fuel: FUEL_CAP } };
  return pieceOf(cls, { stamp: params }, [program], { controls: fixture.controls });
}

export const stampAt = (hz: number, step: number, cell: number): JsonObject[] =>
  [{ t: step * Math.floor(FLICKS / hz), seq: 0, control: 'stamp', value: cell, writer: 'you', player: 1 }];
