import type { Vec3 } from './glb.ts';

export interface LwoPolygon { index: number; points: number[]; surface: string }
export interface LwoLayer { number: number; name: string; points: Vec3[]; polygons: LwoPolygon[] }
export interface Lwo { layers: LwoLayer[]; surfaces: { name: string; color: Vec3 }[] }

function string0(b: Buffer, at: number): { text: string; next: number } {
  const end = b.indexOf(0, at);
  if (end < 0) throw Error(`a name at byte ${at} has no terminating zero`);
  const length = end - at + 1;
  return { text: b.toString('latin1', at, end), next: at + length + (length % 2) };
}

function vx(b: Buffer, at: number): { value: number; next: number } {
  return b[at] === 0xff ? { value: b.readUInt32BE(at) & 0x00ffffff, next: at + 4 } : { value: b.readUInt16BE(at), next: at + 2 };
}

export function readLwo(b: Buffer): Lwo {
  if (b.toString('latin1', 0, 4) !== 'FORM' || b.toString('latin1', 8, 12) !== 'LWO2') throw Error('the file is no LWO2 FORM');
  const end = Math.min(b.length, 8 + b.readUInt32BE(4));
  const tags: string[] = [];
  const lwo: Lwo = { layers: [], surfaces: [] };
  let layer: LwoLayer | undefined;
  const current = (): LwoLayer => {
    if (!layer) { layer = { number: 0, name: '', points: [], polygons: [] }; lwo.layers.push(layer); }
    return layer;
  };
  for (let at = 12; at + 8 <= end;) {
    const id = b.toString('latin1', at, at + 4);
    const size = b.readUInt32BE(at + 4);
    const body = at + 8;
    const stop = body + size;
    if (id === 'TAGS') for (let p = body; p < stop;) { const s = string0(b, p); tags.push(s.text); p = s.next; }
    if (id === 'LAYR') {
      layer = { number: b.readUInt16BE(body), name: string0(b, body + 16).text, points: [], polygons: [] };
      lwo.layers.push(layer);
    }
    if (id === 'PNTS') for (let p = body; p + 12 <= stop; p += 12) current().points.push([b.readFloatBE(p), b.readFloatBE(p + 4), b.readFloatBE(p + 8)]);
    if (id === 'POLS' && b.toString('latin1', body, body + 4) === 'FACE') {
      const l = current();
      for (let p = body + 4; p < stop;) {
        const count = b.readUInt16BE(p) & 0x03ff;
        p += 2;
        const points: number[] = [];
        for (let k = 0; k < count; k++) { const v = vx(b, p); points.push(v.value); p = v.next; }
        l.polygons.push({ index: l.polygons.length, points, surface: '' });
      }
    }
    if (id === 'PTAG' && b.toString('latin1', body, body + 4) === 'SURF') {
      const l = current();
      for (let p = body + 4; p < stop;) {
        const poly = vx(b, p);
        const tag = b.readUInt16BE(poly.next);
        p = poly.next + 2;
        const target = l.polygons[poly.value];
        if (target) target.surface = tags[tag] ?? '';
      }
    }
    if (id === 'SURF') {
      const name = string0(b, body);
      let color: Vec3 = [0.8, 0.8, 0.8];
      for (let p = string0(b, name.next).next; p + 6 <= stop;) {
        const sub = b.toString('latin1', p, p + 4);
        const length = b.readUInt16BE(p + 4);
        if (sub === 'COLR') color = [b.readFloatBE(p + 6), b.readFloatBE(p + 10), b.readFloatBE(p + 14)];
        p += 6 + length + (length % 2);
      }
      lwo.surfaces.push({ name: name.text, color });
    }
    at = stop + (size % 2);
  }
  return lwo;
}

export interface Mdd { times: number[]; frames: Vec3[][] }

export function readMdd(b: Buffer): Mdd {
  if (b.length < 8) throw Error('the file is shorter than an MDD header');
  const count = b.readInt32BE(0);
  const points = b.readInt32BE(4);
  const size = 8 + count * 4 + count * points * 12;
  if (count < 1 || points < 1 || b.length < size) throw Error(`the MDD header says ${count} frames of ${points} points (${size} bytes) and the file holds ${b.length}`);
  const times = Array.from({ length: count }, (_, f) => b.readFloatBE(8 + f * 4));
  const start = 8 + count * 4;
  const frames = Array.from({ length: count }, (_, f) => Array.from({ length: points }, (_, p) => {
    const at = start + (f * points + p) * 12;
    return [b.readFloatBE(at), b.readFloatBE(at + 4), b.readFloatBE(at + 8)] as Vec3;
  }));
  return { times, frames };
}

export interface VtkCell { section: 'VERTICES' | 'LINES' | 'POLYGONS' | 'TRIANGLE_STRIPS'; index: number; cell: number; points: number[] }
export interface Vtk { title: string; points: Vec3[]; cells: VtkCell[]; normals?: Vec3[]; uvs?: [number, number][]; dropped: string[] }

const CELL_ORDER = ['VERTICES', 'LINES', 'POLYGONS', 'TRIANGLE_STRIPS'] as const;

export function readVtk(b: Buffer): Vtk {
  const lines = b.toString('latin1').split(/\r?\n/);
  if (!/^# vtk DataFile Version [0-9.]+/.test(lines[0] ?? '')) throw Error('the file has no legacy VTK header');
  if ((lines[2] ?? '').trim() !== 'ASCII') throw Error(`the file is ${(lines[2] ?? '').trim()}, and this reader reads ASCII`);
  const words = lines.slice(3).join(' ').split(/\s+/).filter(Boolean);
  let i = 0;
  const next = (): string => { if (i >= words.length) throw Error('the file ends inside a section'); return words[i++]!; };
  const num = (): number => { const v = Number(next()); if (!Number.isFinite(v)) throw Error(`the word ${words[i - 1]} isn't a number`); return v; };
  if (next() !== 'DATASET' || next() !== 'POLYDATA') throw Error('the file holds no DATASET POLYDATA');
  const vtk: Vtk = { title: (lines[1] ?? '').trim(), points: [], cells: [], dropped: [] };
  const found: Omit<VtkCell, 'cell'>[] = [];
  let data = '';
  let count = 0;
  while (i < words.length) {
    const word = next();
    if (word === 'POINTS') {
      const n = num();
      next();
      for (let p = 0; p < n; p++) vtk.points.push([num(), num(), num()]);
    } else if ((CELL_ORDER as readonly string[]).includes(word)) {
      const n = num();
      num();
      for (let c = 0; c < n; c++) {
        const size = num();
        found.push({ section: word as VtkCell['section'], index: c, points: Array.from({ length: size }, () => num()) });
      }
      if (word === 'VERTICES' || word === 'LINES') vtk.dropped.push(`${word} (${n} cells)`);
    } else if (word === 'POINT_DATA' || word === 'CELL_DATA') {
      data = word;
      count = num();
    } else if (word === 'SCALARS') {
      const name = next();
      next();
      const width = words[i] === 'LOOKUP_TABLE' ? 1 : num();
      if (next() !== 'LOOKUP_TABLE') throw Error(`the SCALARS ${name} names no LOOKUP_TABLE`);
      next();
      for (let k = 0; k < count * width; k++) num();
      vtk.dropped.push(`${data} SCALARS ${name}`);
    } else if (word === 'NORMALS') {
      next();
      next();
      const normals = Array.from({ length: count }, () => [num(), num(), num()] as Vec3);
      if (data === 'POINT_DATA') vtk.normals = normals;
      else vtk.dropped.push(`${data} NORMALS`);
    } else if (word === 'TEXTURE_COORDINATES') {
      next();
      const width = num();
      next();
      const uvs = Array.from({ length: count }, () => { const row = Array.from({ length: width }, () => num()); return [row[0] ?? 0, row[1] ?? 0] as [number, number]; });
      if (data === 'POINT_DATA' && width === 2) vtk.uvs = uvs;
      else vtk.dropped.push(`${data} TEXTURE_COORDINATES`);
    } else {
      throw Error(`the file holds the section ${word}, which this reader doesn't read`);
    }
  }
  let cell = 0;
  for (const section of CELL_ORDER) for (const c of found.filter((x) => x.section === section)) vtk.cells.push({ ...c, cell: cell++ });
  return vtk;
}
