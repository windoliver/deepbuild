import { decodePng } from './png.mjs';
import { refusal } from './ase.mjs';

const DIRECTIONS = new Set(['forward', 'reverse', 'pingpong', 'pingpong_reverse']);
const isRect = (r, keys) => r && keys.every((k) => Number.isInteger(r[k]) && r[k] >= 0);
const isBox = (r) => r && Number.isInteger(r.x) && Number.isInteger(r.y) && isRect(r, ['w', 'h']);
const PLANT = process.env.DEEP_2377_PLANT;

const rateOf = (r) => {
  const [p, q] = Array.isArray(r) ? r : [r, 1];
  return Number.isInteger(p) && Number.isInteger(q) && p > 0 && q > 0 ? [p, q] : undefined;
};
const pivotOf = (p) => (Number.isFinite(p?.x) && Number.isFinite(p?.y) ? [p.x, p.y] : undefined);
const beatsOf = (list, frames) => (Array.isArray(list) ? list : []).map((b, i) => {
  if (!['beat', 'hit'].includes(b?.kind) || !Number.isInteger(b.frame) || b.frame < 0 || b.frame >= frames.length) throw refusal('sprite_unreadable', `the sheet's beat ${i} isn't a beat or a hit on one of frames 0 to ${frames.length - 1}`);
  const start = frames.slice(0, b.frame).reduce((ms, f) => ms + f.duration, 0);
  return { kind: b.kind, frame: b.frame, time: Number.isFinite(b.time) ? b.time : start, hold: Number.isFinite(b.hold) ? b.hold : 0 };
});

export function readSheet(jsonBytes, pngs) {
  const images = [pngs ?? []].flat();
  let doc;
  try {
    doc = JSON.parse(Buffer.from(jsonBytes).toString('utf8'));
  } catch (e) {
    throw refusal('sprite_unreadable', `the sheet's JSON doesn't parse: ${e.message}`);
  }
  const listed = Array.isArray(doc?.frames) ? doc.frames.map((f) => [f.filename, f]) : Object.entries(doc?.frames ?? {});
  if (!listed.length) throw refusal('sprite_unreadable', 'the sheet\'s JSON lists no frames');
  if (!images.length) throw refusal('sheet_image_missing', `the sheet's JSON names the image ${JSON.stringify(doc?.meta?.image ?? '')}, and no image was given`);
  const decoded = [];
  const pageOf = (page, label) => {
    if (images[page] === undefined) throw refusal('sheet_image_missing', `${label} sits on page ${page}, and ${images.length} image${images.length === 1 ? ' was' : 's were'} given`, { page });
    try {
      decoded[page] ??= decodePng(images[page]);
    } catch (e) {
      throw refusal('sprite_unreadable', `the sheet's image ${page} is no PNG the import reads: ${e.message}`);
    }
    return decoded[page];
  };
  const frames = listed.map(([name, f], i) => {
    const label = `frame ${i} (${JSON.stringify(name)})`;
    const sheet = pageOf(Number.isInteger(f.page) && f.page >= 0 ? f.page : 0, label);
    if (!isRect(f.frame, ['x', 'y', 'w', 'h'])) throw refusal('sprite_unreadable', `${label} has no frame rectangle`, { frame: i });
    if (f.rotated) throw refusal('sprite_rotated', `${label} is stored turned in the sheet, which the import doesn't read`, { frame: i });
    const { x, y, w, h } = f.frame;
    if (x + w > sheet.width || y + h > sheet.height) throw refusal('sprite_unreadable', `${label} reaches past the sheet's ${sheet.width} × ${sheet.height} px`, { frame: i });
    const trim = isRect(f.spriteSourceSize, ['x', 'y', 'w', 'h']) ? f.spriteSourceSize : { x: 0, y: 0, w, h };
    const source = isRect(f.sourceSize, ['w', 'h']) ? f.sourceSize : { w, h };
    if (trim.w !== w || trim.h !== h || trim.x + w > source.w || trim.y + h > source.h) throw refusal('sprite_unreadable', `${label}'s trimmed ${w} × ${h} px at (${trim.x}, ${trim.y}) doesn't fit its ${source.w} × ${source.h} px source`, { frame: i });
    const data = new Uint8Array(w * h * 4);
    for (let row = 0; row < h; row += 1) data.set(sheet.data.subarray(((y + row) * sheet.width + x) * 4, ((y + row) * sheet.width + x + w) * 4), row * w * 4);
    const duration = Number.isInteger(f.duration) && f.duration > 0 ? f.duration : 100;
    return { name, width: w, height: h, data, offset: [trim.x, trim.y], source: [source.w, source.h], duration };
  });
  const tags = (doc?.meta?.frameTags ?? []).map((t) => {
    if (typeof t?.name !== 'string' || !Number.isInteger(t.from) || !Number.isInteger(t.to) || t.from > t.to || t.to >= frames.length) throw refusal('sprite_unreadable', `the sheet's tag ${JSON.stringify(t?.name)} doesn't name frames 0 to ${frames.length - 1}`);
    const repeat = t.repeat === undefined ? 0 : Number(t.repeat);
    if (!Number.isInteger(repeat) || repeat < 0 || repeat > 0xffff) throw refusal('sprite_unreadable', `the sheet's tag ${JSON.stringify(t.name)} repeats ${JSON.stringify(t.repeat)} times, not a whole number 0 to 65535`, { tag: t.name });
    return { name: t.name, from: t.from, to: t.to, direction: DIRECTIONS.has(t.direction) ? t.direction : 'forward', repeat, data: typeof t.data === 'string' ? t.data : '' };
  });
  const slices = (PLANT === 'sheet_reads_no_slices' ? [] : doc?.meta?.slices ?? []).map((s) => {
    const keys = Array.isArray(s?.keys) ? s.keys : [];
    if (typeof s?.name !== 'string' || !keys.length || !keys.every((k) => Number.isInteger(k?.frame) && k.frame >= 0 && isBox(k.bounds) && (k.center === undefined || isBox(k.center)) && (k.pivot === undefined || [k.pivot.x, k.pivot.y].every(Number.isInteger)))) throw refusal('sprite_unreadable', `the sheet's slice ${JSON.stringify(s?.name)} has no keys of {frame, bounds: {x, y, w, h}} with an optional center and pivot`, { slice: s?.name });
    return { name: s.name, keys: keys.map((k) => ({ frame: k.frame, ...k.bounds, ...(k.center && { center: k.center }), ...(k.pivot && { pivot: { x: k.pivot.x, y: k.pivot.y } }) })) };
  });
  const meta = doc?.meta ?? {};
  return { frames, tags, slices, rate: rateOf(meta.frame_rate), pivot: pivotOf(meta.pivot), beats: beatsOf(meta.beats, frames) };
}
