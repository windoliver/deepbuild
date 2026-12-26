import { inflateSync } from 'node:zlib';
import { Refused } from './rings.mjs';

const TYPE_BYTES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };

function lzw(input, expected) {
  const out = Buffer.alloc(expected);
  let o = 0, bit = 0, width = 9;
  let table = [];
  const reset = () => { table = Array.from({ length: 258 }, (_, i) => (i < 256 ? Buffer.from([i]) : Buffer.alloc(0))); width = 9; };
  const read = () => {
    let v = 0;
    for (let i = 0; i < width; i++) {
      const byte = input[(bit + i) >> 3];
      if (byte === undefined) return 257;
      v = (v << 1) | ((byte >> (7 - ((bit + i) & 7))) & 1);
    }
    bit += width;
    return v;
  };
  reset();
  let prev = null;
  for (;;) {
    const code = read();
    if (code === 257) break;
    if (code === 256) { reset(); prev = null; continue; }
    let entry;
    if (code < table.length) entry = table[code];
    else if (prev) entry = Buffer.concat([prev, prev.subarray(0, 1)]);
    else throw new Refused('geo.tiff', 'its LZW data names a code before any');
    if (prev) table.push(Buffer.concat([prev, entry.subarray(0, 1)]));
    o += entry.copy(out, o);
    if (o >= expected) break;
    prev = entry;
    if (table.length + 1 >= 1 << width && width < 12) width++;
  }
  return out;
}

const SAMPLES = { 1: { 8: 'u8', 16: 'u16', 32: 'u32' }, 2: { 16: 'i16', 32: 'i32' }, 3: { 32: 'f32', 64: 'f64' } };
const READS = { u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, f64: 8 };

function metadataItem(text, name) {
  const found = typeof text === 'string' ? text.match(new RegExp(`<Item[^>]*name="${name}"[^>]*>([^<]*)</Item>`, 'i')) : null;
  return found ? Number(found[1].trim()) : undefined;
}

export function readTiff(bytes, role = 'height') {
  const order = bytes.toString('latin1', 0, 2);
  if (order !== 'II' && order !== 'MM') throw new Refused('geo.tiff', 'it is no TIFF file');
  const le = order === 'II';
  const u16 = (o) => (le ? bytes.readUInt16LE(o) : bytes.readUInt16BE(o));
  const u32 = (o) => (le ? bytes.readUInt32LE(o) : bytes.readUInt32BE(o));
  const magic = u16(2);
  if (magic === 43) throw new Refused('geo.tiff', 'it is a BigTIFF, which this import doesn\'t read');
  if (magic !== 42) throw new Refused('geo.tiff', 'it is no TIFF file');
  const ifd = u32(4);
  const count = u16(ifd);
  const tags = new Map();
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + 12 * i;
    const [tag, type, n] = [u16(at), u16(at + 2), u32(at + 4)];
    const size = (TYPE_BYTES[type] ?? 1) * n;
    const where = size <= 4 ? at + 8 : u32(at + 8);
    const one = (k) => {
      const o = where + k * (TYPE_BYTES[type] ?? 1);
      switch (type) {
        case 3: return u16(o);
        case 4: return u32(o);
        case 8: return le ? bytes.readInt16LE(o) : bytes.readInt16BE(o);
        case 9: return le ? bytes.readInt32LE(o) : bytes.readInt32BE(o);
        case 11: return le ? bytes.readFloatLE(o) : bytes.readFloatBE(o);
        case 12: return le ? bytes.readDoubleLE(o) : bytes.readDoubleBE(o);
        case 5: return u32(o) / u32(o + 4);
        default: return bytes[o];
      }
    };
    tags.set(tag, type === 2 ? bytes.toString('latin1', where, where + n).replace(/\0+$/, '') : Array.from({ length: n }, (_, k) => one(k)));
  }
  const first = (t, fallback) => (tags.has(t) ? tags.get(t)[0] : fallback);
  const width = first(256), height = first(257);
  const bits = first(258, 1), format = first(339, 1), bands = first(277, 1);
  const compression = first(259, 1), predictor = first(317, 1);
  if (bands !== 1) throw new Refused('geo.tiff_bands', `it has ${bands} bands; a ${role} import reads one`);
  const data = role === 'data';
  const dtype = data ? SAMPLES[format]?.[bits] ?? null : format === 2 && bits === 16 ? 'i16' : format === 2 && bits === 32 ? 'i32' : format === 3 && bits === 32 ? 'f32' : null;
  if (!dtype) throw new Refused('geo.tiff_type', `its samples are ${bits}-bit ${{ 1: 'unsigned', 2: 'signed', 3: 'float' }[format] ?? `format ${format}`}; a ${role} import reads ${data ? 'u8, u16, u32, i16, i32, f32 or f64' : 'i16, i32 or f32'}`);
  if (data) {
    const scale = metadataItem(tags.get(42112), 'SCALE') ?? 1, offset = metadataItem(tags.get(42112), 'OFFSET') ?? 0;
    if (scale !== 1 || offset !== 0) throw new Refused('geo.tiff_scale', `its GDAL_METADATA tag (42112) gives scale ${scale} and offset ${offset}; a data grid holds the file's values as they are, so a scale other than 1 or an offset other than 0 is refused`);
  }
  if (![1, 5, 8, 32946].includes(compression)) throw new Refused('geo.tiff', `its compression ${compression} isn't read; it reads none, LZW and deflate`);
  const tiled = tags.has(322);
  const [bw, bh] = tiled ? [first(322), first(323)] : [width, first(278, height)];
  const offsets = tags.get(tiled ? 324 : 273), lengths = tags.get(tiled ? 325 : 279);
  const across = Math.ceil(width / bw);
  const step = READS[dtype];
  const values = new Float64Array(width * height);
  offsets.forEach((offset, k) => {
    const raw = bytes.subarray(offset, offset + lengths[k]);
    const rows = tiled ? bh : Math.min(bh, height - k * bh);
    const size = bw * rows * step;
    let block = compression === 1 ? raw : compression === 5 ? lzw(raw, size) : inflateSync(raw);
    if (predictor === 2 && step === 8) throw new Refused('geo.tiff', 'its predictor 2 on 8-byte samples isn\'t read');
    if (predictor === 2) {
      block = Buffer.from(block);
      for (let r = 0; r < rows; r++) for (let c = 1; c < bw; c++) {
        const o = (r * bw + c) * step, p = o - step;
        if (step === 1) block[o] = (block[o] + block[p]) & 255;
        else if (step === 2) le ? block.writeInt16LE((block.readInt16LE(o) + block.readInt16LE(p)) << 16 >> 16, o) : block.writeInt16BE((block.readInt16BE(o) + block.readInt16BE(p)) << 16 >> 16, o);
        else le ? block.writeInt32LE((block.readInt32LE(o) + block.readInt32LE(p)) | 0, o) : block.writeInt32BE((block.readInt32BE(o) + block.readInt32BE(p)) | 0, o);
      }
    } else if (predictor !== 1) throw new Refused('geo.tiff', `its predictor ${predictor} isn't read`);
    const [bx, by] = tiled ? [(k % across) * bw, Math.floor(k / across) * bh] : [0, k * bh];
    for (let r = 0; r < rows; r++) for (let c = 0; c < bw; c++) {
      const [x, y] = [bx + c, by + r];
      if (x >= width || y >= height) continue;
      const o = (r * bw + c) * step;
      values[y * width + x] = sample(block, o, dtype, le);
    }
  });
  const keys = new Map();
  const dir = tags.get(34735);
  if (dir) for (let i = 4; i + 3 < dir.length; i += 4) {
    const [id, where, n, at] = dir.slice(i, i + 4);
    keys.set(id, where === 0 ? at : where === 34736 ? tags.get(34736)?.slice(at, at + n) : where === 34737 ? tags.get(34737)?.slice(at, at + n - 1) : undefined);
  }
  const nodataText = tags.get(42113);
  return {
    width, height, dtype, values,
    scale: tags.get(33550), tie: tags.get(33922), transform: tags.get(34264), keys,
    nodata: typeof nodataText === 'string' && nodataText.trim() !== '' ? Number(nodataText) : undefined,
  };
}

function sample(block, o, dtype, le) {
  switch (dtype) {
    case 'u8': return block[o];
    case 'u16': return le ? block.readUInt16LE(o) : block.readUInt16BE(o);
    case 'i16': return le ? block.readInt16LE(o) : block.readInt16BE(o);
    case 'u32': return le ? block.readUInt32LE(o) : block.readUInt32BE(o);
    case 'i32': return le ? block.readInt32LE(o) : block.readInt32BE(o);
    case 'f64': return le ? block.readDoubleLE(o) : block.readDoubleBE(o);
    default: return le ? block.readFloatLE(o) : block.readFloatBE(o);
  }
}

export function georeferenced(t) {
  const model = t.keys.get(1024);
  const point = t.keys.get(1025) === 2;
  let a, b, c, d, e, f;
  if (t.transform) [a, b, c, , d, e, f] = [t.transform[0], t.transform[1], t.transform[3], 0, t.transform[4], t.transform[5], t.transform[7]];
  else if (t.scale && t.tie) {
    const [i, j, , x, y] = t.tie;
    [a, b, d, e] = [t.scale[0], 0, 0, -t.scale[1]];
    c = x - i * a;
    f = y - j * e;
  } else throw new Refused('geo.crs_missing', 'it holds no georeference: no model tie point and pixel scale, and no model transformation');
  const shift = point ? 0 : 0.5;
  const toModel = (col, row) => [a * (col + shift) + b * (row + shift) + c, d * (col + shift) + e * (row + shift) + f];
  const det = a * e - b * d;
  const toCell = (x, y) => {
    const [u, v] = [x - c, y - f];
    return [(e * u - b * v) / det - shift, (-d * u + a * v) / det - shift];
  };
  return { geographic: model === 2 || (model === undefined && Math.abs(a) < 360), projected: model === 1, toModel, toCell };
}
