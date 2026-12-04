import { expect } from 'vitest';
import { readGlb, type Mesh } from './fixtures/planted/mesh.mjs';
import { isObject, jsonOf, show, type Done, type Line } from './helpers.ts';

export interface Piece { name: string; cell: number; hull: number[][]; mesh: Mesh }
export interface FractureAsset { source: string; pieces: Piece[]; bonds: { a: string; b: string }[]; raw: Line }

export function fractureOf(d: Done, what: string): FractureAsset {
  const raw = jsonOf(d.files.fracture!, `${what}'s fracture`);
  const nodes = new Map(readGlb(d.files.pieces!).map((m) => [m.name, m]));
  expect(Array.isArray(raw.pieces) && Array.isArray(raw.bonds), `${what}'s fracture holds pieces and bonds: ${show(raw, 400)}`).toBe(true);
  const pieces = (raw.pieces as Line[]).map((p, i) => {
    expect(isObject(p) && typeof p.name === 'string' && Array.isArray(p.hull) && Number.isInteger(p.cell), `${what}: pieces[${i}] is {name, cell, hull}: ${show(p, 300)}`).toBe(true);
    const mesh = nodes.get(p.name as string);
    expect(mesh !== undefined, `${what}: the pieces glTF holds a node named ${String(p.name)}`).toBe(true);
    return { name: p.name as string, cell: p.cell as number, hull: p.hull as number[][], mesh: mesh! };
  });
  expect(nodes.size, `${what}: the pieces glTF holds one node per piece`).toBe(pieces.length);
  const bonds = (raw.bonds as Line[]).map((b) => ({ a: String(b.a), b: String(b.b) }));
  return { source: String(raw.source), pieces, bonds, raw };
}

export const bondKey = (a: string, b: string): string => [a, b].sort().join(' | ');

export function names(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\w-])${escaped}([^\\w-]|$)`).test(text);
}
