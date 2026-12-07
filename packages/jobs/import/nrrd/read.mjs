import { gunzipSync } from 'node:zlib';

const MOST = 256;
const TYPES = {
  u8: ['uchar', 'unsigned char', 'uint8', 'uint8_t'],
  u16: ['ushort', 'unsigned short', 'unsigned short int', 'uint16', 'uint16_t'],
  f32: ['float'],
};
const WIDTH = { u8: 1, u16: 2, f32: 4 };

export class Refused extends Error {
  constructor(code, reason) {
    super(reason);
    this.code = code;
  }
}

function headerOf(bytes) {
  const magic = bytes.subarray(0, 8).toString('latin1');
  if (!/^NRRD000[1-5]$/.test(magic)) throw new Refused('nrrd_magic', `the file starts ${JSON.stringify(magic)}, not an NRRD magic line`);
  const fields = {};
  let at = bytes.indexOf(0x0a) + 1;
  while (at > 0 && at < bytes.length) {
    const end = bytes.indexOf(0x0a, at);
    const stop = end < 0 ? bytes.length : end;
    const line = bytes.subarray(at, stop).toString('latin1').replace(/\r$/, '');
    at = stop + 1;
    if (line === '') return { fields, data: at };
    if (line.startsWith('#') || /^[^:]+:=/.test(line)) continue;
    const colon = line.indexOf(': ');
    if (colon < 0) throw new Refused('nrrd_header', `the header line ${JSON.stringify(line)} is no field`);
    fields[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 2).trim();
  }
  throw new Refused('nrrd_header', 'the header has no blank line before the data');
}

function dtypeOf(type) {
  const t = type.toLowerCase();
  const found = Object.entries(TYPES).find(([, names]) => names.includes(t));
  if (!found) throw new Refused('nrrd_type', `the voxel type is ${JSON.stringify(type)}; an import reads u8, u16 or f32`);
  return found[0];
}

function vectorsOf(text) {
  return [...text.matchAll(/\(([^)]*)\)|none/g)].map((m) => (m[1] === undefined ? null : m[1].split(',').map(Number)));
}

function spacingOf(fields, n) {
  if (fields['space directions']) {
    const dirs = vectorsOf(fields['space directions']).filter((d) => d !== null);
    if (dirs.length !== n || dirs.some((d) => d.some((x) => !Number.isFinite(x)))) throw new Refused('nrrd_space', `space directions ${JSON.stringify(fields['space directions'])} doesn't give ${n} vectors`);
    return dirs.map((d) => Math.hypot(...d));
  }
  if (fields.spacings) {
    const s = fields.spacings.split(/\s+/).map(Number);
    if (s.length !== n || s.some((x) => !Number.isFinite(x) || x <= 0)) throw new Refused('nrrd_space', `spacings ${JSON.stringify(fields.spacings)} doesn't give ${n} sizes`);
    return s;
  }
  return Array(n).fill(1);
}

function bigEndian(fields, dtype) {
  if (WIDTH[dtype] === 1) return false;
  const endian = (fields.endian ?? '').toLowerCase();
  if (endian !== 'big' && endian !== 'little') throw new Refused('nrrd_endian', `the endian field is ${JSON.stringify(fields.endian ?? null)}; a ${dtype} file says big or little`);
  return endian === 'big';
}

export function readNrrd(bytes, plant) {
  const { fields, data } = headerOf(bytes);
  if (fields['data file'] || fields.datafile) throw new Refused('nrrd_detached', 'the data lies in a detached file, which an import is never given');
  const dimension = Number(fields.dimension);
  if (dimension !== 3) throw new Refused('nrrd_dimension', `the file has ${fields.dimension} axes; a volume has 3`);
  const dims = (fields.sizes ?? '').split(/\s+/).map(Number);
  if (dims.length !== 3 || dims.some((d) => !Number.isInteger(d) || d < 1)) throw new Refused('nrrd_sizes', `sizes ${JSON.stringify(fields.sizes)} isn't three whole sizes`);
  const over = dims.findIndex((d) => d > MOST);
  if (over >= 0) throw new Refused('nrrd_axis_over', `axis ${over} holds ${dims[over]} voxels, over the ${MOST} a volume's axis holds`);
  const dtype = dtypeOf(fields.type ?? '');
  const spacing = spacingOf(fields, 3);
  const encoding = (fields.encoding ?? '').toLowerCase();
  let raw;
  if (encoding === 'raw') raw = bytes.subarray(data);
  else if (encoding === 'gzip' || encoding === 'gz') raw = gunzipSync(bytes.subarray(data));
  else throw new Refused('nrrd_encoding', `the encoding is ${JSON.stringify(fields.encoding ?? null)}; an import reads raw and gzip`);
  const width = WIDTH[dtype];
  const count = dims[0] * dims[1] * dims[2];
  if (raw.length < count * width) throw new Refused('nrrd_short', `the data holds ${raw.length} bytes, short of the ${count * width} its sizes need`);
  const swap = bigEndian(fields, dtype) && plant !== 'nrrd_ignores_byte_order';
  const grid = Buffer.alloc(count * width);
  const body = raw.subarray(0, count * width);
  for (let i = 0; i < count; i++) {
    for (let b = 0; b < width; b++) grid[i * width + b] = body[i * width + (swap ? width - 1 - b : b)];
  }
  return { dims, dtype, spacing, grid };
}
