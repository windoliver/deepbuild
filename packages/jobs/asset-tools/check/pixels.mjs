import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import avifFactory from './vendor/avif_dec.js';
import webpFactory from './vendor/webp_dec.js';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const AVIF_BRANDS = new Set(['avif', 'avis']);

export function formatOf(bytes, name = '') {
  const b = Buffer.from(bytes);
  if (b.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('latin1', 4, 8) === 'ftyp' && AVIF_BRANDS.has(b.toString('latin1', 8, 12))) return 'avif';
  if (['II*\0', 'MM\0*'].includes(b.toString('latin1', 0, 4))) return 'tiff';
  if (/\.tga$/i.test(name)) return 'tga';
  return 'other';
}

function loaded(factory, wasm) {
  let module;
  return () => {
    if (!module) {
      const compiled = new WebAssembly.Module(readFileSync(new URL(wasm, import.meta.url)));
      module = { noInitialRun: true, instantiateWasm: (imports, done) => { const i = new WebAssembly.Instance(compiled, imports); done(i); return i.exports; } };
      factory(module);
    }
    return module;
  };
}
const avif = loaded(avifFactory, './vendor/avif_dec.wasm');
const webp = loaded(webpFactory, './vendor/webp_dec.wasm');

const rgba8 = (width, height, data) => ({ width, height, depth: 8, data: new Uint16Array(Uint8Array.from(data)) });

function decodeWebp(b) {
  const image = webp().decode(b);
  if (!image) throw Error('the WebP decoder refuses it');
  return rgba8(image.width, image.height, image.data);
}

function boxes(b, from, to) {
  const out = [];
  for (let at = from; at + 8 <= to;) {
    const size = b.readUInt32BE(at);
    if (size < 8 || at + size > to) break;
    out.push({ type: b.toString('latin1', at + 4, at + 8), start: at + 8, end: at + size });
    at += size;
  }
  return out;
}

function avifDepth(b) {
  const meta = boxes(b, 0, b.length).find((x) => x.type === 'meta');
  const iprp = meta && boxes(b, meta.start + 4, meta.end).find((x) => x.type === 'iprp');
  const ipco = iprp && boxes(b, iprp.start, iprp.end).find((x) => x.type === 'ipco');
  const pixi = ipco && boxes(b, ipco.start, ipco.end).find((x) => x.type === 'pixi');
  return pixi && b[pixi.start + 4] > 0 ? b[pixi.start + 5] : 8;
}

function decodeAvif(b) {
  const depth = avifDepth(b) > 8 ? 16 : 8;
  const image = avif().decode(b, depth);
  if (!image) throw Error('the AVIF decoder refuses it');
  return depth === 8 ? rgba8(image.width, image.height, image.data) : { width: image.width, height: image.height, depth, data: Uint16Array.from(image.data) };
}

function expand(width, height, depth, channels, sample) {
  const data = new Uint16Array(width * height * 4);
  const max = 2 ** depth - 1;
  for (let i = 0; i < width * height; i++) {
    const s = (c) => sample(i, c);
    const [r, g, b, a] = channels === 1 ? [s(0), s(0), s(0), max] : channels === 2 ? [s(0), s(0), s(0), s(1)] : channels === 3 ? [s(0), s(1), s(2), max] : [s(0), s(1), s(2), s(3)];
    data.set([r, g, b, a], i * 4);
  }
  return data;
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

function decodePng(b) {
  let at = 8;
  let head;
  let palette;
  let transparency;
  const idat = [];
  while (at + 8 <= b.length) {
    const length = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + length);
    at += 12 + length;
    if (type === 'IHDR') head = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colour: data[9], interlace: data[12] };
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!head) throw Error('the PNG holds no IHDR chunk');
  if (head.interlace) throw Error('the PNG is interlaced');
  const { width, height, depth, colour } = head;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colour];
  if (!channels) throw Error(`the PNG has colour type ${colour}`);
  const bits = depth * channels;
  const stride = Math.ceil((width * bits) / 8);
  const step = Math.max(1, bits >> 3);
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length < height * (stride + 1)) throw Error('the PNG\'s image data is short');
  const rows = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const at2 = y * stride + x;
      const a = x >= step ? rows[at2 - step] : 0;
      const up = y > 0 ? rows[at2 - stride] : 0;
      const c = x >= step && y > 0 ? rows[at2 - stride - step] : 0;
      const p = [0, a, up, (a + up) >> 1, paeth(a, up, c)][filter];
      if (p === undefined) throw Error(`the PNG's row ${y} has the filter ${filter}`);
      rows[at2] = (raw[y * (stride + 1) + 1 + x] + p) & 0xff;
    }
  }
  const value = (i, c) => {
    const bit = ((i % width) * channels + c) * depth;
    const row = Math.floor(i / width) * stride;
    if (depth === 16) return rows.readUInt16BE(row + bit / 8);
    if (depth === 8) return rows[row + bit / 8];
    return (rows[row + (bit >> 3)] >> (8 - depth - (bit & 7))) & (2 ** depth - 1);
  };
  if (colour === 3) {
    if (!palette) throw Error('the PNG has colour type 3 and no PLTE chunk');
    return { width, height, depth: 8, data: expand(width, height, 8, 4, (i, c) => (c < 3 ? palette[value(i, 0) * 3 + c] : transparency?.[value(i, 0)] ?? 255)) };
  }
  const out = depth < 8 ? 8 : depth;
  const scale = depth < 8 ? (v) => Math.round((v * 255) / (2 ** depth - 1)) : (v) => v;
  const keyed = transparency && (colour === 0 || colour === 2) ? [0, 2, 4].slice(0, channels).map((o) => transparency.readUInt16BE(o)) : undefined;
  const data = expand(width, height, out, channels, (i, c) => scale(value(i, c)));
  if (keyed) for (let i = 0; i < width * height; i++) if (keyed.every((k, c) => value(i, c) === k)) data[i * 4 + 3] = 0;
  return { width, height, depth: out, data };
}

function decodeTga(b) {
  const idLength = b[0];
  const mapType = b[1];
  const type = b[2];
  const [mapFirst, mapLength, mapBits] = [b.readUInt16LE(3), b.readUInt16LE(5), b[7]];
  const [width, height, bits, descriptor] = [b.readUInt16LE(12), b.readUInt16LE(14), b[16], b[17]];
  if (![1, 2, 3, 9, 10, 11].includes(type)) throw Error(`the TGA has image type ${type}`);
  const mapAt = 18 + idLength;
  const mapStep = Math.ceil(mapBits / 8);
  let at = mapAt + (mapType ? mapLength * mapStep : 0);
  const step = Math.ceil(bits / 8);
  const pixels = Buffer.alloc(width * height * step);
  if (type < 9) b.copy(pixels, 0, at, at + pixels.length);
  else {
    for (let out = 0; out < pixels.length;) {
      const head = b[at++];
      const count = (head & 0x7f) + 1;
      if (head & 0x80) { for (let k = 0; k < count; k++) b.copy(pixels, out + k * step, at, at + step); at += step; } else { b.copy(pixels, out, at, at + count * step); at += count * step; }
      out += count * step;
    }
  }
  const colour = (bytes, n, size) => {
    if (size === 1) return [bytes[n], bytes[n], bytes[n], 255];
    if (size === 2) {
      const v = bytes.readUInt16LE(n);
      const five = (x) => ((x & 31) << 3) | ((x & 31) >> 2);
      return [five(v >> 10), five(v >> 5), five(v), bits === 16 && descriptor & 15 ? (v >> 15) * 255 : 255];
    }
    return [bytes[n + 2], bytes[n + 1], bytes[n], size === 4 ? bytes[n + 3] : 255];
  };
  const bottomUp = !(descriptor & 0x20);
  const rightToLeft = Boolean(descriptor & 0x10);
  const data = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = ((bottomUp ? height - 1 - y : y) * width + (rightToLeft ? width - 1 - x : x)) * step;
      const rgba = type % 8 === 1 ? colour(b, mapAt + (pixels.readUIntLE(n, step) - mapFirst) * mapStep, mapStep) : colour(pixels, n, type % 8 === 3 ? 1 : step);
      data.set(rgba, (y * width + x) * 4);
    }
  }
  return { width, height, depth: 8, data };
}

function lzw(input, expected) {
  const out = Buffer.alloc(expected);
  let length = 0;
  let table = [];
  let width = 9;
  let bit = 0;
  let previous;
  const reset = () => { table = Array.from({ length: 258 }, (_, i) => (i < 256 ? [i] : [])); width = 9; };
  const read = () => {
    let code = 0;
    for (let k = 0; k < width; k++, bit++) code = (code << 1) | ((input[bit >> 3] >> (7 - (bit & 7))) & 1);
    return code;
  };
  reset();
  while (bit + width <= input.length * 8 && length < expected) {
    const code = read();
    if (code === 257) break;
    if (code === 256) { reset(); previous = undefined; continue; }
    const entry = code < table.length ? table[code] : [...previous, previous[0]];
    for (const v of entry) if (length < expected) out[length++] = v;
    if (previous) table.push([...previous, entry[0]]);
    previous = entry;
    if (table.length + 1 >= 1 << width && width < 12) width++;
  }
  return out;
}

function packBits(input, expected) {
  const out = Buffer.alloc(expected);
  let length = 0;
  for (let at = 0; at < input.length && length < expected;) {
    const n = input.readInt8(at++);
    if (n >= 0) { input.copy(out, length, at, at + n + 1); length += n + 1; at += n + 1; } else if (n !== -128) { out.fill(input[at], length, length + 1 - n); length += 1 - n; at++; }
  }
  return out;
}

const TIFF_TYPES = { 1: 1, 3: 2, 4: 4, 16: 8 };

function decodeTiff(b) {
  const little = b[0] === 0x49;
  const u16 = (at) => (little ? b.readUInt16LE(at) : b.readUInt16BE(at));
  const u32 = (at) => (little ? b.readUInt32LE(at) : b.readUInt32BE(at));
  const ifd = u32(4);
  const tags = new Map();
  for (let i = 0; i < u16(ifd); i++) {
    const at = ifd + 2 + i * 12;
    const [tag, type, count] = [u16(at), u16(at + 2), u32(at + 4)];
    const size = TIFF_TYPES[type];
    if (!size) continue;
    const from = size * count <= 4 ? at + 8 : u32(at + 8);
    tags.set(tag, Array.from({ length: count }, (_, k) => (size === 1 ? b[from + k] : size === 2 ? u16(from + k * 2) : u32(from + k * 4))));
  }
  const one = (tag, fallback) => tags.get(tag)?.[0] ?? fallback;
  const [width, height] = [one(256), one(257)];
  const samples = one(277, 1);
  const depth = one(258, 1);
  const [compression, photometric, predictor] = [one(259, 1), one(262), one(317, 1)];
  if (!tags.get(258).every((d) => d === depth) || ![8, 16].includes(depth)) throw Error(`the TIFF has ${tags.get(258).join(', ')} bits a sample`);
  if (one(284, 1) !== 1) throw Error('the TIFF stores its samples in separate planes');
  if (one(339, 1) !== 1) throw Error('the TIFF\'s samples aren\'t unsigned integers');
  if (![0, 1, 2, 3].includes(photometric)) throw Error(`the TIFF has photometric interpretation ${photometric}`);
  const tiled = tags.has(322);
  const [blockW, blockH] = tiled ? [one(322), one(323)] : [width, one(278, height)];
  const offsets = tags.get(tiled ? 324 : 273);
  const counts = tags.get(tiled ? 325 : 279);
  const bytesPer = depth / 8;
  const pixelBytes = samples * bytesPer;
  const across = Math.ceil(width / blockW);
  const raster = Buffer.alloc(width * height * pixelBytes);
  offsets.forEach((offset, n) => {
    const expected = blockW * blockH * pixelBytes;
    const input = b.subarray(offset, offset + counts[n]);
    const block = compression === 1 ? input : compression === 5 ? lzw(input, expected) : compression === 8 || compression === 32946 ? inflateSync(input) : compression === 32773 ? packBits(input, expected) : undefined;
    if (!block) throw Error(`the TIFF has compression ${compression}`);
    const [left, top] = [(n % across) * blockW, Math.floor(n / across) * blockH];
    const rows = tiled ? blockH : Math.min(blockH, height - top);
    for (let y = 0; y < rows && top + y < height; y++) {
      const row = Buffer.from(block.subarray(y * blockW * pixelBytes, (y + 1) * blockW * pixelBytes));
      if (predictor === 2) {
        for (let k = samples; k < row.length / bytesPer; k++) {
          if (depth === 8) row[k] = (row[k] + row[k - samples]) & 0xff;
          else {
            const sum = ((little ? row.readUInt16LE(k * 2) : row.readUInt16BE(k * 2)) + (little ? row.readUInt16LE((k - samples) * 2) : row.readUInt16BE((k - samples) * 2))) & 0xffff;
            if (little) row.writeUInt16LE(sum, k * 2); else row.writeUInt16BE(sum, k * 2);
          }
        }
      }
      const span = Math.min(blockW, width - left) * pixelBytes;
      row.copy(raster, ((top + y) * width + left) * pixelBytes, 0, span);
    }
  });
  const sample = (i, c) => (depth === 8 ? raster[i * samples + c] : little ? raster.readUInt16LE((i * samples + c) * 2) : raster.readUInt16BE((i * samples + c) * 2));
  const max = 2 ** depth - 1;
  if (photometric === 3) {
    const map = tags.get(320);
    const entries = 2 ** depth;
    return { width, height, depth: 8, data: expand(width, height, 8, 3, (i, c) => Math.round(map[c * entries + sample(i, 0)] / 257)) };
  }
  const base = photometric === 2 ? 3 : 1;
  const alpha = samples > base;
  const channels = base === 3 ? (alpha ? 4 : 3) : alpha ? 2 : 1;
  return { width, height, depth, data: expand(width, height, depth, channels, (i, c) => (photometric === 0 && c === 0 ? max - sample(i, c) : sample(i, c))) };
}

const DECODERS = { png: decodePng, webp: decodeWebp, avif: decodeAvif, tga: decodeTga, tiff: decodeTiff };

export function decodePixels(bytes, name = '') {
  const b = Buffer.from(bytes);
  const decode = DECODERS[formatOf(b, name)];
  if (!decode) throw Error('it is no PNG, WebP, AVIF, TGA or TIFF image');
  return decode(b);
}
