export type Vec3 = [number, number, number];
export interface Polygon { index: number; corners: number[]; surface: string | undefined }
export interface Layer { number: number; name: string; points: Vec3[]; polygons: Polygon[] }
export interface Surface { name: string; colour: Vec3 | undefined }
export interface Lwo { form: string; layers: Layer[]; surfaces: Surface[] }

function nameAt(b: Buffer, at: number, end: number): { name: string; next: number } {
  let stop = at;
  while (stop < end && b[stop] !== 0) stop += 1;
  const next = stop + 1;
  return { name: b.toString('latin1', at, stop), next: next + (next & 1) };
}

function vertexAt(b: Buffer, at: number): { index: number; next: number } {
  if (b[at] === 0xff) return { index: b.readUInt32BE(at) & 0x00ffffff, next: at + 4 };
  return { index: b.readUInt16BE(at), next: at + 2 };
}

export function readLwo(bytes: Uint8Array): Lwo {
  const b = Buffer.from(bytes);
  if (b.length < 12 || b.toString('latin1', 0, 4) !== 'FORM') throw Error('the file is no IFF FORM');
  const form = b.toString('latin1', 8, 12);
  if (form !== 'LWO2' && form !== 'LWO3') throw Error(`the file is a FORM ${form}, and this reader reads LWO2 and LWO3`);
  const subSize = form === 'LWO3' ? 4 : 2;
  const end = Math.min(b.length, 8 + b.readUInt32BE(4));
  const tags: string[] = [];
  const layers: Layer[] = [];
  const surfaces: Surface[] = [];
  let layer: Layer | undefined;
  let polsBase = -1;
  const current = (): Layer => {
    if (!layer) { layer = { number: 0, name: '', points: [], polygons: [] }; layers.push(layer); }
    return layer;
  };
  for (let at = 12; at + 8 <= end;) {
    const id = b.toString('latin1', at, at + 4);
    const size = b.readUInt32BE(at + 4);
    const start = at + 8;
    const stop = Math.min(end, start + size);
    at = start + size + (size & 1);
    if (id === 'TAGS') {
      for (let p = start; p < stop;) { const n = nameAt(b, p, stop); tags.push(n.name); p = n.next; }
    } else if (id === 'LAYR') {
      layer = { number: b.readUInt16BE(start), name: nameAt(b, start + 16, stop).name, points: [], polygons: [] };
      layers.push(layer);
    } else if (id === 'PNTS') {
      const l = current();
      for (let p = start; p + 12 <= stop; p += 12) l.points.push([b.readFloatBE(p), b.readFloatBE(p + 4), b.readFloatBE(p + 8)]);
    } else if (id === 'POLS') {
      const l = current();
      if (b.toString('latin1', start, start + 4) !== 'FACE') { polsBase = -1; continue; }
      polsBase = l.polygons.length;
      for (let p = start + 4; p + 2 <= stop;) {
        const count = b.readUInt16BE(p) & 0x03ff;
        p += 2;
        const corners: number[] = [];
        for (let k = 0; k < count; k += 1) { const v = vertexAt(b, p); corners.push(v.index); p = v.next; }
        l.polygons.push({ index: l.polygons.length, corners, surface: undefined });
      }
    } else if (id === 'PTAG') {
      const l = current();
      if (polsBase < 0 || b.toString('latin1', start, start + 4) !== 'SURF') continue;
      for (let p = start + 4; p + 4 <= stop;) {
        const v = vertexAt(b, p);
        const tag = b.readUInt16BE(v.next);
        p = v.next + 2;
        const polygon = l.polygons[polsBase + v.index];
        if (polygon) polygon.surface = tags[tag];
      }
    } else if (id === 'SURF') {
      const name = nameAt(b, start, stop);
      const source = nameAt(b, name.next, stop);
      const surface: Surface = { name: name.name, colour: undefined };
      for (let p = source.next; p + 4 + subSize <= stop;) {
        const sub = b.toString('latin1', p, p + 4);
        const length = subSize === 4 ? b.readUInt32BE(p + 4) : b.readUInt16BE(p + 4);
        const body = p + 4 + subSize;
        if (sub === 'COLR' && length >= 12) surface.colour = [b.readFloatBE(body), b.readFloatBE(body + 4), b.readFloatBE(body + 8)];
        p = body + length + (length & 1);
      }
      surfaces.push(surface);
    }
  }
  return { form, layers, surfaces };
}

export function newell(points: Vec3[], corners: number[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  corners.forEach((c, k) => {
    const a = points[c]!;
    const b = points[corners[(k + 1) % corners.length]!]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  });
  return n;
}

export const zNegated = (v: Vec3): Vec3 => [v[0], v[1], -v[2]];
export const layerName = (l: Layer): string => l.name || `layer ${l.number}`;
