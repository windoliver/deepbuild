import { expect } from 'vitest';
import { brief, isObject, logicAnswers, programOf, seeded, type Json, type JsonObject, type Program } from '../546-redraft-5364/deep.ts';

const LIB = 'sense.sight@1.0.0';
export const HZ = 60;
export const CLASS = 'data_view';
export const SAMPLES = 1025;
export const UNITS = 300;
export const EYE_RANGE_M = 27;
const SIDES = 2;
const RIDGE_M = 40;
const MEMORY_64 = Buffer.from([0x02, 0x01, 0x40, 0x40]);
const MEMORY_127 = Buffer.from([0x02, 0x01, 0x7f, 0x7f]);

export interface Sense { driver: Program; lib: Program; links: Json }

export function firstParty(): Sense {
  const [reply] = logicAnswers([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's packs: ${brief(reply)}`).toBe(true);
  const assets = isObject(reply!['assets']) ? reply!['assets'] : {};
  const bytes = (sha: Json | undefined): Buffer => {
    const b64 = typeof sha === 'string' ? assets[sha] : undefined;
    expect(typeof b64, `first_party carries the asset ${String(sha)}`).toBe('string');
    return Buffer.from(b64 as string, 'base64');
  };
  const packs = (Array.isArray(reply!['packs']) ? reply!['packs'] : []).filter(isObject);
  const lib = packs.map((p) => (isObject(p['libs']) ? p['libs'][LIB] : undefined)).find(isObject);
  expect(lib, `a first-party pack carries ${LIB}`).toBeDefined();
  const fixtures = Array.isArray(lib!['fixtures']) ? lib!['fixtures'] : [];
  const own = JSON.parse(bytes(fixtures[0]).toString('utf8')) as JsonObject;
  const params = (own['item'] as JsonObject)['params'] as JsonObject;
  const given = bytes(params['program']);
  const at = given.indexOf(MEMORY_64);
  expect(at >= 0 && given.indexOf(MEMORY_64, at + 1) < 0, `${LIB}'s own fixture's driver imports 64 pages of memory once`).toBe(true);
  const driver = programOf(Buffer.concat([given.subarray(0, at), MEMORY_127, given.subarray(at + MEMORY_64.length)]));
  return { driver, lib: programOf(bytes(lib!['asset'])), links: params['links'] ?? null };
}

const word = (code: number, i = 0): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(code, 0); b.writeUInt32LE(i, 4); return b; };
function eyeRow(side: number, x: number, z: number, range: number): Buffer {
  const b = Buffer.alloc(40);
  [x, z, 2, range].forEach((v, i) => b.writeDoubleLE(v, 8 * i));
  b.writeInt32LE(1, 32);
  b.writeInt32LE(side, 36);
  return b;
}
function unitRow(side: number, x: number, z: number): Buffer {
  const b = Buffer.alloc(40);
  [x, z, 0].forEach((v, i) => b.writeDoubleLE(v, 8 * i));
  [side, 1, 0].forEach((v, i) => b.writeInt32LE(v, 24 + 4 * i));
  return b;
}

function script(spread: number, range: number): Program {
  const header = Buffer.alloc(128);
  [SAMPLES, SAMPLES, 8, 4, spread, SIDES, UNITS, UNITS].forEach((v, i) => header.writeUInt32LE(v, 4 * i));
  [-(SAMPLES - 1) / 2, -(SAMPLES - 1) / 2, 1].forEach((v, i) => header.writeDoubleLE(v, 32 + 8 * i));
  header.writeBigInt64LE(959n, 56);
  [1, 2].forEach((bits, s) => header.writeUInt32LE(bits, 64 + 4 * s));
  const random = seeded(959);
  const parts: Buffer[] = [header];
  for (let i = 0; i < UNITS; i++) {
    const [x, z] = [Math.round(random() * 1000 - 500), Math.round(random() * 1000 - 500)];
    parts.push(word(1, i), eyeRow(i % SIDES, x, z, range), word(2, i), unitRow(i % SIDES, x, z));
  }
  parts.push(word(0), word(3));
  return programOf(Buffer.concat(parts));
}

function ridgedPlate(): Program {
  const b = Buffer.alloc(4 * SAMPLES * SAMPLES);
  const half = (SAMPLES - 1) / 2;
  for (let j = 0; j < SAMPLES; j++) for (let i = 0; i < SAMPLES; i++) b.writeFloatLE(Math.abs(j - half) < 8 ? RIDGE_M : 0, 4 * (j * SAMPLES + i));
  return programOf(b);
}

export function sightPiece(s: Sense, spread: number, range = EYE_RANGE_M): JsonObject {
  const fog = (2 * Math.floor((SAMPLES - 1) / 8)) ** 2;
  const writes = {
    blip: { type: 'i32', count: UNITS }, blip_pos: { type: 'vec2', count: UNITS }, fog: { type: 'i32', count: fog }, ghost: { type: 'i32', count: UNITS * SIDES },
    ghost_kind: { type: 'i32', count: UNITS * SIDES }, ghost_pos: { type: 'vec2', count: UNITS * SIDES }, seen: { type: 'i32', count: UNITS },
  };
  const [rows, heights] = [script(spread, range), ridgedPlate()];
  return {
    seed: 959, class: CLASS,
    assets: { [s.driver.sha]: s.driver.b64, [s.lib.sha]: s.lib.b64, [rows.sha]: rows.b64, [heights.sha]: heights.b64 },
    items: { sense: { kind: 'logic@1', params: { program: s.driver.sha, step_rate: HZ, writes, assets: [rows.sha, heights.sha], budget: { fuel: 10_000_000, memory: 8 }, links: s.links } } },
  };
}
