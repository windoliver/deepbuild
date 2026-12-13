import { decodePng } from './png.mjs';
import { refusal } from './ase.mjs';

const DIRECTIONS = new Set(['forward', 'reverse', 'pingpong', 'pingpong_reverse']);
const isRect = (r, keys) => r && keys.every((k) => Number.isInteger(r[k]) && r[k] >= 0);

export function readSheet(jsonBytes, pngBytes) {
  let doc;
  try {
    doc = JSON.parse(Buffer.from(jsonBytes).toString('utf8'));
  } catch (e) {
    throw refusal('sprite_unreadable', `the sheet's JSON doesn't parse: ${e.message}`);
  }
  const listed = Array.isArray(doc?.frames) ? doc.frames.map((f) => [f.filename, f]) : Object.entries(doc?.frames ?? {});
  if (!listed.length) throw refusal('sprite_unreadable', 'the sheet\'s JSON lists no frames');
  if (pngBytes === undefined) throw refusal('sheet_image_missing', `the sheet's JSON names the image ${JSON.stringify(doc?.meta?.image ?? '')}, and no image was given`);
  let sheet;
  try {
    sheet = decodePng(pngBytes);
  } catch (e) {
    throw refusal('sprite_unreadable', `the sheet's image is no PNG the import reads: ${e.message}`);
  }
  const frames = listed.map(([name, f], i) => {
    const label = `frame ${i} (${JSON.stringify(name)})`;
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
    return { name: t.name, from: t.from, to: t.to, direction: DIRECTIONS.has(t.direction) ? t.direction : 'forward', data: typeof t.data === 'string' ? t.data : '' };
  });
  return { frames, tags };
}
