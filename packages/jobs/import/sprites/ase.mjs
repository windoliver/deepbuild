import { inflateSync } from 'node:zlib';

export const refusal = (code, message, extra = {}) => Object.assign(Error(message), { refusal: { code, ...extra } });

const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color dodge', 'color burn', 'hard light', 'soft light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'addition', 'subtract', 'divide'];
const DIRECTIONS = ['forward', 'reverse', 'pingpong', 'pingpong_reverse'];

function reader(b) {
  let at = 0;
  const need = (n) => {
    if (at + n > b.length) throw refusal('sprite_unreadable', `the file is cut short at byte ${at}`);
  };
  const r = {
    get at() { return at; },
    seek(n) { at = n; },
    skip(n) { need(n); at += n; },
    u8() { need(1); return b[at++]; },
    u16() { need(2); const v = b.readUInt16LE(at); at += 2; return v; },
    i16() { need(2); const v = b.readInt16LE(at); at += 2; return v; },
    i32() { need(4); const v = b.readInt32LE(at); at += 4; return v; },
    u32() { need(4); const v = b.readUInt32LE(at); at += 4; return v; },
    bytes(n) { need(n); const v = b.subarray(at, at + n); at += n; return v; },
    string() { return r.bytes(r.u16()).toString('utf8'); },
  };
  return r;
}

function pixelsOf(raw, depth, w, h, palette, transparent, background) {
  const out = new Uint8Array(w * h * 4);
  const size = depth / 8;
  if (raw.length < w * h * size) throw refusal('sprite_unreadable', `a cel of ${w} × ${h} px holds ${raw.length} bytes, short of its pixels`);
  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4;
    if (depth === 32) out.set(raw.subarray(i * 4, i * 4 + 4), o);
    else if (depth === 16) { out[o] = out[o + 1] = out[o + 2] = raw[i * 2]; out[o + 3] = raw[i * 2 + 1]; }
    else {
      const v = raw[i];
      if (v === transparent && !background) continue;
      const c = palette[v] ?? [0, 0, 0, 255];
      out.set(c, o);
    }
  }
  return out;
}

const mul = (a, b) => {
  const t = a * b + 0x80;
  return ((t >> 8) + t) >> 8;
};

function blendNormal(dst, o, s, so, opacity) {
  const sa = mul(s[so + 3], opacity);
  if (sa === 0) return;
  const ba = dst[o + 3];
  if (ba === 0) {
    dst[o] = s[so]; dst[o + 1] = s[so + 1]; dst[o + 2] = s[so + 2]; dst[o + 3] = sa;
    return;
  }
  const ra = sa + ba - mul(ba, sa);
  for (let c = 0; c < 3; c += 1) dst[o + c] = dst[o + c] + Math.trunc(((s[so + c] - dst[o + c]) * sa) / ra);
  dst[o + 3] = ra;
}

function readFrames(r, frames, depth, header) {
  const layers = [];
  const tags = [];
  const slices = [];
  let palette = [];
  const out = [];
  let tagged = -1;
  for (let f = 0; f < frames; f += 1) {
    const start = r.at;
    const size = r.u32();
    if (r.u16() !== 0xf1fa) throw refusal('sprite_unreadable', `frame ${f} has no frame mark at byte ${start + 4}`);
    const old = r.u16();
    const duration = r.u16();
    r.skip(2);
    const count = r.u32() || old;
    const cels = [];
    for (let c = 0; c < count; c += 1) {
      const at = r.at;
      const length = r.u32();
      const type = r.u16();
      if (length < 6) throw refusal('sprite_unreadable', `frame ${f}'s chunk at byte ${at} is shorter than its header`);
      if (type !== 0x2020) tagged = -1;
      if (type === 0x2004) {
        const flags = r.u16();
        const kind = r.u16();
        const level = r.u16();
        r.skip(4);
        const blend = r.u16();
        const opacity = r.u8();
        r.skip(3);
        const name = r.string();
        if (kind === 2) throw refusal('sprite_tilemap', `the layer ${JSON.stringify(name)} is a tilemap layer, which the sprite import doesn't read`, { layer: name });
        layers.push({ name, visible: (flags & 1) === 1, background: (flags & 8) === 8, group: kind === 1, level, blend, opacity: header.flags & 1 ? opacity : 255 });
      } else if (type === 0x2005) {
        const layer = r.u16();
        const x = r.i16();
        const y = r.i16();
        const opacity = r.u8();
        const kind = r.u16();
        r.skip(7);
        if (kind === 1) cels.push({ layer, link: r.u16() });
        else if (kind === 0 || kind === 2) {
          const w = r.u16();
          const h = r.u16();
          const body = r.bytes(at + length - r.at);
          const raw = kind === 2 ? inflateSync(body) : body;
          cels.push({ layer, x, y, opacity, w, h, raw });
        } else throw refusal('sprite_tilemap', `frame ${f} has a cel of type ${kind}, a tilemap cel, which the sprite import doesn't read`);
      } else if (type === 0x2018) {
        tagged = tags.length;
        const n = r.u16();
        r.skip(8);
        for (let t = 0; t < n; t += 1) {
          const from = r.u16();
          const to = r.u16();
          const direction = DIRECTIONS[r.u8()] ?? 'forward';
          const repeat = r.u16();
          r.skip(10);
          tags.push({ name: r.string(), from, to, direction, repeat });
        }
      } else if (type === 0x2020 && tagged >= 0 && tagged < tags.length) {
        if (r.u32() & 1) tags[tagged].data = r.string();
        tagged += 1;
      } else if (type === 0x2022) {
        const n = r.u32();
        const flags = r.u32();
        r.skip(4);
        const slice = { name: r.string(), keys: [] };
        for (let k = 0; k < n; k += 1) {
          const key = { frame: r.u32(), x: r.i32(), y: r.i32(), w: r.u32(), h: r.u32() };
          if (flags & 1) key.center = { x: r.i32(), y: r.i32(), w: r.u32(), h: r.u32() };
          if (flags & 2) key.pivot = { x: r.i32(), y: r.i32() };
          slice.keys.push(key);
        }
        slices.push(slice);
      } else if (type === 0x2019) {
        r.u32();
        const first = r.u32();
        const last = r.u32();
        r.skip(8);
        palette = palette.slice();
        for (let i = first; i <= last; i += 1) {
          const flags = r.u16();
          palette[i] = [r.u8(), r.u8(), r.u8(), r.u8()];
          if (flags & 1) r.string();
        }
      }
      r.seek(at + length);
    }
    r.seek(start + size);
    out.push({ duration, cels });
  }
  return { layers, tags, slices, palette, frames: out };
}

function shown(layers) {
  const parents = [];
  return layers.map((l) => {
    parents.length = l.level;
    const visible = l.visible && parents.every((p) => p.visible);
    parents[l.level] = l;
    return visible && !l.group;
  });
}

export function readAse(bytes, layersMode = 'merge') {
  const b = Buffer.from(bytes);
  const r = reader(b);
  r.u32();
  if (r.u16() !== 0xa5e0) throw refusal('sprite_unreadable', 'the file has no .aseprite mark at byte 4, so it is no .ase or .aseprite file');
  const frames = r.u16();
  const width = r.u16();
  const height = r.u16();
  const depth = r.u16();
  const flags = r.u32();
  r.skip(10);
  const transparent = r.u8();
  r.seek(128);
  if (![8, 16, 32].includes(depth)) throw refusal('sprite_unreadable', `the file's color depth is ${depth} bits, none of 8, 16 and 32`);
  const read = readFrames(r, frames, depth, { flags });
  const palette = read.palette;
  const visible = shown(read.layers);
  const decoded = read.frames.map((fr) => fr.cels);
  const celOf = (f, layer) => {
    let cel = decoded[f].find((c) => c.layer === layer);
    for (let hops = 0; cel?.link !== undefined && hops < frames; hops += 1) cel = decoded[cel.link]?.find((c) => c.layer === layer);
    return cel?.raw ? cel : undefined;
  };
  for (const [i, l] of read.layers.entries()) {
    if (visible[i] && l.blend !== 0) throw refusal('sprite_blend', `the layer ${JSON.stringify(l.name)} blends by ${BLENDS[l.blend] ?? l.blend}, and the import merges layers that blend normally`, { layer: l.name });
  }
  const groups = layersMode === 'each' ? read.layers.map((l, i) => (visible[i] ? [i] : null)).filter(Boolean) : [read.layers.map((_, i) => i).filter((i) => visible[i])];
  const frameImages = (members) => read.frames.map((fr, f) => {
    const data = new Uint8Array(width * height * 4);
    for (const i of members) {
      const cel = celOf(f, i);
      if (!cel) continue;
      const l = read.layers[i];
      const px = pixelsOf(cel.raw, depth, cel.w, cel.h, palette, transparent, l.background);
      const opacity = mul(l.opacity, cel.opacity);
      for (let y = 0; y < cel.h; y += 1) {
        const dy = cel.y + y;
        if (dy < 0 || dy >= height) continue;
        for (let x = 0; x < cel.w; x += 1) {
          const dx = cel.x + x;
          if (dx < 0 || dx >= width) continue;
          blendNormal(data, (dy * width + dx) * 4, px, (y * cel.w + x) * 4, opacity);
        }
      }
    }
    return { width, height, data, duration: fr.duration };
  });
  return {
    width, height,
    tags: read.tags,
    slices: read.slices,
    layers: groups.map((members) => ({ name: members.length === 1 && layersMode === 'each' ? read.layers[members[0]].name : null, frames: frameImages(members) })),
  };
}
