import { inflateSync } from 'node:zlib';
import { MODES, draw, toBytes } from './blend.mjs';

export const refusal = (code, message, extra = {}) => Object.assign(Error(message), { refusal: { code, ...extra } });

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

function pixelsOf(raw, depth, w, h, palette, transparent, background, plant) {
  const out = new Uint8Array(w * h * 4);
  const size = depth / 8;
  if (raw.length < w * h * size) throw refusal('sprite_unreadable', `a cel of ${w} × ${h} px holds ${raw.length} bytes, short of its pixels`);
  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4;
    if (depth === 32) out.set(raw.subarray(i * 4, i * 4 + 4), o);
    else if (depth === 16) { out[o] = out[o + 1] = out[o + 2] = raw[i * 2]; out[o + 3] = raw[i * 2 + 1]; }
    else {
      const v = raw[i];
      if (v === transparent && (plant === 'background_index_cleared' || (!background && plant !== 'index_drawn_above'))) continue;
      const c = palette[v] ?? [0, 0, 0, 255];
      out.set(c, o);
    }
  }
  return out;
}

function readFrames(r, frames, plant) {
  const layers = [];
  const dropped = [];
  let owner;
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
      const said = owner;
      owner = undefined;
      if (type === 0x2004) {
        const flags = r.u16();
        const kind = r.u16();
        const level = r.u16();
        r.skip(4);
        const blend = r.u16();
        const opacity = r.u8();
        r.skip(3);
        const name = r.string();
        if (kind > 2) throw refusal('sprite_unreadable', `the layer ${JSON.stringify(name)} is of type ${kind}, none of image, group and tilemap`, { layer: name });
        if (blend >= MODES.length) throw refusal('sprite_blend', `the layer ${JSON.stringify(name)} blends by mode ${blend}, none of the file format's ${MODES.length}`, { layer: name });
        owner = `the layer ${JSON.stringify(name)}`;
        if (kind === 2) dropped.push({ what: 'tile_layer', where: `the tile layer ${JSON.stringify(name)}, left out of every frame until #2379 reads it` });
        layers.push({ name, visible: (flags & 1) === 1, background: (flags & 8) === 8, reference: (flags & 64) === 64, kind: ['image', 'group', 'tile'][kind], level, blend, opacity });
      } else if (type === 0x2005) {
        const layer = r.u16();
        const x = r.i16();
        const y = r.i16();
        const opacity = r.u8();
        const kind = r.u16();
        const z = r.i16();
        r.skip(5);
        owner = `the cel of the layer ${JSON.stringify(layers[layer]?.name ?? layer)} at frame ${f}`;
        if (kind === 1) cels.push({ layer, link: r.u16() });
        else if (kind === 0 || kind === 2) {
          const w = r.u16();
          const h = r.u16();
          const body = r.bytes(at + length - r.at);
          const raw = kind === 2 ? inflateSync(body) : body;
          cels.push({ layer, x, y, opacity, z, w, h, raw });
        } else if (kind !== 3 || layers[layer]?.kind !== 'tile') throw refusal('sprite_unreadable', `frame ${f} has a cel of type ${kind} on the layer ${JSON.stringify(layers[layer]?.name ?? layer)}, which isn't the tile layer a tilemap cel needs`);
      } else if (type === 0x2007) {
        if (r.u16() === 2) dropped.push({ what: 'color_profile', where: 'the file\'s embedded ICC color profile; its colors are read as sRGB' });
      } else if (type === 0x2023) {
        owner = 'a tileset';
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
      } else if (type === 0x2020 && said) {
        if (r.u32() & 7) dropped.push({ what: 'user_data', where: `the user data on ${said}` });
      } else if (type === 0x2022) {
        const n = r.u32();
        const flags = r.u32();
        r.skip(4);
        const slice = { name: r.string(), keys: [] };
        owner = `the slice ${JSON.stringify(slice.name)}`;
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
        if (f === 0 && !palette.length) owner = 'the sprite';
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
  return { layers, tags, slices, palette, frames: out, dropped: plant === 'drops_tile_layer_silently' ? [] : dropped };
}

function treeOf(layers, plant) {
  const root = { children: [], level: -1, kept: true, path: '' };
  const open = [root];
  layers.forEach((l, i) => {
    while (open.at(-1).level >= l.level) open.pop();
    const up = open.at(-1);
    const node = { i, layer: l, level: l.level, path: up.path ? `${up.path}/${l.name}` : l.name, children: [] };
    node.kept = up.kept && (l.visible || plant === 'merges_hidden') && !l.reference && l.kind !== 'tile';
    if (node.kept) up.children.push(node);
    open.push(node);
  });
  return root.children;
}

const imagesOf = (nodes) => nodes.flatMap((n) => (n.layer.kind === 'image' ? [n] : imagesOf(n.children)));

export function readAse(bytes, layersMode = 'merge', plant = undefined) {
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
  r.skip(5);
  const ratio = [r.u8(), r.u8()];
  r.seek(128);
  if (![8, 16, 32].includes(depth)) throw refusal('sprite_unreadable', `the file's color depth is ${depth} bits, none of 8, 16 and 32`);
  if (ratio[0] && ratio[1] && ratio[0] !== ratio[1]) throw refusal('sprite.pixel_ratio', `the file's pixels are ${ratio[0]}:${ratio[1]} (width to height), and a sprite's pixels draw square, so it would draw stretched; nothing was written`, { ratio: ratio.join(':') });
  const read = readFrames(r, frames, plant);
  const { palette, layers } = read;
  const decoded = read.frames.map((fr) => fr.cels);
  const celOf = (f, layer) => {
    let cel = decoded[f].find((c) => c.layer === layer);
    for (let hops = 0; cel?.link !== undefined && hops < frames; hops += 1) cel = decoded[cel.link]?.find((c) => c.layer === layer);
    return cel?.raw ? cel : undefined;
  };
  const opacityOf = (l) => (flags & 1 || plant === 'layer_opacity_always' ? l.opacity / 255 : 1);
  const blendOf = (l) => (plant === 'multiply_as_normal' && l.blend === 1 ? 0 : l.blend);
  const paint = (buf, i, f, opacity, blend) => {
    const cel = celOf(f, i);
    if (!cel) return;
    const px = pixelsOf(cel.raw, depth, cel.w, cel.h, palette, transparent, layers[i].background, plant);
    const alpha = (opacity * cel.opacity) / 255 / 255;
    for (let y = 0; y < cel.h; y += 1) {
      const dy = cel.y + y;
      if (dy < 0 || dy >= height) continue;
      for (let x = 0; x < cel.w; x += 1) {
        const [dx, s] = [cel.x + x, (y * cel.w + x) * 4];
        if (dx >= 0 && dx < width && px[s + 3]) draw(buf, (dy * width + dx) * 4, [px[s] / 255, px[s + 1] / 255, px[s + 2] / 255], px[s + 3] * alpha, blend);
      }
    }
  };
  const render = (nodes, f, buf, inherited) => {
    const zOf = (n) => (n.layer.kind === 'image' ? celOf(f, n.i)?.z ?? 0 : 0);
    const order = nodes.map((n, k) => ({ n, k, z: zOf(n) })).sort((a, c) => a.k + a.z - (c.k + c.z) || a.z - c.z);
    for (const { n } of order) {
      const [l, opacity, blend] = [n.layer, opacityOf(n.layer), blendOf(n.layer)];
      if (l.kind === 'image') paint(buf, n.i, f, opacity * inherited, blend);
      else if (!(flags & 2)) render(n.children, f, buf, plant === 'group_opacity_always' ? inherited * opacity : inherited);
      else if (blend === 0 && (opacity >= 1 || n.children.length <= 1)) render(n.children, f, buf, inherited * opacity);
      else {
        const own = new Float64Array(buf.length);
        render(n.children, f, own, 1);
        for (let p = 0; p < own.length; p += 4) if (own[p + 3] > 0) draw(buf, p, [own[p] / own[p + 3], own[p + 1] / own[p + 3], own[p + 2] / own[p + 3]], own[p + 3] * opacity * inherited, blend);
      }
    }
  };
  const tree = treeOf(layers, plant);
  const images = imagesOf(tree);
  const ids = new Map();
  const linksOf = (members) => {
    const keys = read.frames.map((_, f) => members.map((n) => {
      const cel = celOf(f, n.i);
      if (cel && !ids.has(cel)) ids.set(cel, ids.size);
      return cel ? ids.get(cel) : -1;
    }).join());
    return keys.map((k, f) => (plant === 'writes_linked_apart' ? f : keys.indexOf(k)));
  };
  const frameImages = (draws) => read.frames.map((fr, f) => {
    const buf = new Float64Array(width * height * 4);
    draws(buf, f);
    return { width, height, data: toBytes(buf), duration: fr.duration };
  });
  const out = layersMode === 'each'
    ? images.map((n) => ({ name: n.path, frames: frameImages((buf, f) => paint(buf, n.i, f, 1, 0)), links: linksOf([n]) }))
    : [{ name: null, frames: frameImages((buf, f) => render(tree, f, buf, 1)), links: linksOf(images) }];
  const groupsOf = (nodes) => nodes.flatMap((n) => {
    const own = { name: n.path, opacity: opacityOf(n.layer), blend: MODES[n.layer.blend] };
    if (n.layer.kind === 'image') return [{ ...own, layer: images.indexOf(n) }];
    const children = groupsOf(n.children);
    if (!(flags & 2) || !children.length) return children;
    return [{ ...own, children }];
  });
  return {
    width, height,
    tags: read.tags,
    slices: read.slices,
    dropped: read.dropped,
    ...(depth === 8 && { palette }),
    ...(layersMode === 'each' && { groups: groupsOf(tree) }),
    layers: out,
  };
}
