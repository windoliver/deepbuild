import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decodePng } from './png.mjs';

export const PIXEL = JSON.parse(readFileSync(new URL('./pixel.json', import.meta.url), 'utf8'));

const pixelAt = (img, x, y) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
const shown = (p) => (p[3] === 0 ? 'clear' : p.join(','));

function offsetFault(frames, sheet, images) {
  const doc = JSON.parse(sheet.toString('utf8'));
  const listed = Array.isArray(doc.frames) ? doc.frames.map((f) => [f.filename, f]) : Object.entries(doc.frames);
  const pages = images.map(decodePng);
  for (const [k, [name, f]] of listed.entries()) {
    const png = pages[Number.isInteger(f.page) ? f.page : 0];
    const trim = f.spriteSourceSize ?? { x: 0, y: 0, w: f.frame.w, h: f.frame.h };
    const img = frames[k];
    for (let y = 0; y < img.height; y += 1) {
      for (let x = 0; x < img.width; x += 1) {
        const [sx, sy] = [x - trim.x, y - trim.y];
        const inside = sx >= 0 && sy >= 0 && sx < f.frame.w && sy < f.frame.h;
        const want = inside ? pixelAt(png, f.frame.x + sx, f.frame.y + sy) : [0, 0, 0, 0];
        const got = pixelAt(img, x, y);
        if (want[3] === 0 ? got[3] !== 0 : got.join() !== want.join()) return `frame.${k}'s pixel (${x}, ${y}) is ${shown(got)}, where the sheet's frame ${k} (${JSON.stringify(name)}), trimmed to ${f.frame.w} × ${f.frame.h} px at (${trim.x}, ${trim.y}), has ${shown(want)}`;
      }
    }
  }
  return undefined;
}

function clipFault(id, item, clip, frames, atlas) {
  const columns = item.params?.columns ?? {};
  const tile = Buffer.from(String(columns.tile?.data ?? ''), 'base64').readUInt16LE(0);
  const cells = columns.frames ? Buffer.from(columns.frames.data, 'base64').readUInt8(0) : 1;
  const [p, q] = String(columns.frame_rate?.data?.[0] ?? '1').split('/').map(Number).concat(1);
  const total = clip.reduce((n, f) => n + f.ms, 0);
  const cellAt = (t) => Math.round((t * p) / (q * 1000));
  const between = (t) => Math.abs(cellAt(t) * q * 1000 - t * p) >= p;
  if (cells > 1 && (cellAt(total) !== cells || between(total))) return `items/${id} plays ${cells} cells at ${p}/${q} a second, ${(cells * q * 1000) / p} ms, where its clip lasts ${total} ms`;
  const [w, h] = [frames[0].width, frames[0].height];
  const per = Math.floor(atlas.width / w);
  let start = 0;
  for (const [n, f] of clip.entries()) {
    if (cells > 1 && between(start)) return `items/${id}'s clip frame ${n} starts at ${start} ms, a whole ms or more from any of its cells at ${p}/${q} a second`;
    const first = cells > 1 ? cellAt(start) : 0;
    const last = cells > 1 ? cellAt(start + f.ms) : 1;
    for (let c = first; c < last; c += 1) {
      const [ax, ay] = [((tile + c) % per) * w, Math.floor((tile + c) / per) * h];
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const [got, want] = [pixelAt(atlas, ax + x, ay + y), pixelAt(frames[f.frame], x, y)];
          if (want[3] === 0 ? got[3] !== 0 : got.join() !== want.join()) return `items/${id} draws atlas cell ${tile + c} at ${start} ms, whose pixel (${x}, ${y}) is ${shown(got)}, where frame.${f.frame} has ${shown(want)}`;
        }
      }
    }
    start += f.ms;
  }
  return undefined;
}

function colorsOf(palette, palettes) {
  if (!/^[0-9a-f]{64}$/.test(palette)) return PIXEL.palettes[palette];
  const file = palettes.find((b) => createHash('sha256').update(b).digest('hex') === palette);
  if (!file) return `palette.unreadable: no palette asset given has the ID ${palette}`;
  let colors;
  try { ({ colors } = JSON.parse(file.toString('utf8'))); } catch { colors = undefined; }
  if (!Array.isArray(colors) || !colors.length || colors.length > 256 || !colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c))) return `palette.unreadable: the palette asset ${palette} isn't {colors: [#rrggbb]} of 1 to 256 colors`;
  return colors;
}

function gridFault(frames, { palette, cell }, palettes) {
  const held = colorsOf(palette, palettes);
  if (typeof held === 'string') return held;
  const colors = new Set(held.map((c) => c.toLowerCase()));
  for (const [k, img] of frames.entries()) {
    if (img.width % cell || img.height % cell) return `frame.${k} is ${img.width} × ${img.height} px, not a whole number of ${cell} px cells`;
    for (let y = 0; y < img.height; y += 1) {
      for (let x = 0; x < img.width; x += 1) {
        const px = pixelAt(img, x, y);
        if (px[3] !== 0 && px[3] !== 255) return `frame.${k}'s pixel (${x}, ${y}) has alpha ${px[3]}, not 0 or 255`;
        const hex = `#${px.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        if (px[3] === 255 && !colors.has(hex)) return `frame.${k}'s pixel (${x}, ${y}) is ${hex}, no color of the palette ${palette}`;
      }
    }
  }
  return undefined;
}

export function spritesHold(outputs, job) {
  const bytes = (b64) => Buffer.from(String(b64 ?? ''), 'base64');
  const names = Object.keys(outputs).filter((n) => /^frame\.\d+$/.test(n)).sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)));
  if (!names.length || names.some((n, k) => n !== `frame.${k}`)) return `the frames are ${names.join(', ') || 'none'}, where they run frame.0 to frame.${names.length - 1}`;
  const frames = names.map((n) => decodePng(bytes(outputs[n])));
  const odd = frames.findIndex((f) => f.width !== frames[0].width || f.height !== frames[0].height);
  if (odd >= 0) return `frame.${odd} is ${frames[odd].width} × ${frames[odd].height} px and frame.0 ${frames[0].width} × ${frames[0].height} px, where a flipbook's frames share one size`;
  const file = bytes(job?.inputs?.file);
  const images = [job?.inputs?.image ?? []].flat().map(bytes);
  if (file[4] !== 0xe0 && images.length) {
    const fault = offsetFault(frames, file, images);
    if (fault) return fault;
  }
  const clips = JSON.parse(bytes(outputs.clips).toString('utf8'));
  const doc = JSON.parse(bytes(outputs.fragment).toString('utf8'));
  const sha = createHash('sha256').update(bytes(outputs.atlas)).digest('hex');
  if (doc.assets?.[sha]?.sha256 !== sha) return `the fragment's assets hold no ${sha}, the atlas written beside it`;
  const atlas = decodePng(bytes(outputs.atlas));
  for (const [name, clip] of Object.entries(clips)) {
    const bad = clip.find((f) => !frames[f.frame] || !Number.isInteger(f.ms) || f.ms < 1);
    if (bad) return `the clip ${JSON.stringify(name)} shows frame ${bad.frame} for ${bad.ms} ms, where it shows one of frame.0 to frame.${frames.length - 1} for a whole number of ms above 0`;
    const items = Object.entries(doc.items ?? {}).filter(([, i]) => i?.name === name);
    if (items.length !== 1) return `the fragment holds ${items.length} items named ${JSON.stringify(name)}, where each clip is one`;
    const [id, item] = items[0];
    if (item.kind !== 'marks@1' || item.params?.atlas?.asset !== sha) return `items/${id} is no marks@1 set drawing the atlas ${sha}`;
    const fault = clipFault(id, item, clip, frames, atlas);
    if (fault) return fault;
  }
  return job?.params?.pixel ? gridFault(frames, job.params.pixel, [job?.inputs?.palette ?? []].flat().map(bytes)) : undefined;
}
